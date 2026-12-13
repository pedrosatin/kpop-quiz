#!/usr/bin/env python3
"""Rebuild the database in bounded attempts and restore the cached copy when that fails.

``daily-puzzles-cron`` calls this script from two steps, so a rebuild that
hangs cannot take the fallback down with it
(``docs/decisions/032-rebuild-com-fallback-em-passo-separado.md``):

``rebuild``
    Saves a fallback database to ``<database>.cached`` (see ``--schema-cache``
    below for which one) and runs the collector, the command after ``--``, at
    most 3 times. Each attempt has its own timeout,
    and all of them share the refresh budget: an attempt never runs past it,
    and no attempt starts, nor any wait before one, when what is left of it
    is shorter than the wait plus the shortest useful attempt. The day then
    gets the cached database, as after any other failure.
    With ``--schema-cache``, only a database marked with the current
    migrations hash is reused and copied to the backup. With an absent or
    different marker, the offline publication reserve supplies that backup.
    The refresh then starts with an empty archive.
    Only an attempt that exits with ``EXIT_TRANSIENT`` is repeated, after a
    wait. A deterministic failure, an unknown exit code and an attempt killed
    by its timeout end the step at once, because the same command would fail
    the same way. The step exits with the code of the last attempt, or 124
    when the timeout killed it. SIGINT or SIGTERM kills the running attempt
    and ends the script with 130 or 143.

    With ``--lag-limit SECONDS``, the step reads the lag Wikidata reports,
    with one request (``kpop_scraping/wikidata_lag.py``), after the backup
    is in place and before the first attempt. Above the limit it gives up
    at once with ``EXIT_TRANSIENT``, so the night costs minutes instead of
    the collector's ``maxlag`` budget, and the restore step publishes the
    cached database as after any other failure. When the reading fails the
    attempts run as without the option: the collector has its own retries.
    With ``--skip-when-refreshed-within HOURS`` (needs ``--schema-cache``),
    the step exits ``EXIT_OK`` and touches nothing when the schema marker
    records a completed refresh less than ``HOURS`` ago. The second
    schedule (``refresh-retry.yml``) uses it to refresh only after a night
    whose run did not. A completed refresh writes ``refreshed=true`` to the
    step outputs. Each decision also goes to the job summary.

``restore-cache``
    Runs when the ``rebuild`` step failed or timed out. Deletes the raw
    snapshots and the SQLite ``-journal``, ``-wal`` and ``-shm`` files the
    attempts left behind, puts the cached copy back and emits the
    ``Database not refreshed`` warning. Fails when there is no cached copy.

The workflow runs::

    exec python3 scripts/rebuild_database.py rebuild --schema-cache --database data/kpop.db --lag-limit 10 -- \\
        python main.py --facts --releases --release-rotate "$mode" --database data/kpop.db
    python3 scripts/rebuild_database.py restore-cache --database data/kpop.db

When a step passes ``timeout-minutes`` or the run is cancelled, the runner
sends SIGINT, then SIGTERM, then SIGKILL to the PID of the step's shell and to
no other process. ``exec`` makes that PID this script's, so the signal reaches
the code that stops the attempt.

The attempt limits come from the environment, so tests do not wait minutes:
``REBUILD_MAX_ATTEMPTS`` (3), ``REBUILD_ATTEMPT_TIMEOUT_SECONDS`` (1800),
``REBUILD_RETRY_WAIT_SECONDS`` (600), ``REBUILD_KILL_GRACE_SECONDS`` (30),
``REBUILD_BUDGET_SECONDS`` (2700) and ``REBUILD_MIN_ATTEMPT_SECONDS`` (300).

Importing the module runs nothing: the collector only starts from ``rebuild``.
"""

from __future__ import annotations

import argparse
import math
import os
import shutil
import signal
import subprocess
import sys
import time
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime, timedelta, UTC
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from kpop_scraping import rebuild_cache, wikidata_lag, workflow_commands  # noqa: E402 - direct script invocation needs the repo root on sys.path
from kpop_scraping.exit_codes import EXIT_DETERMINISTIC, EXIT_OK, EXIT_TRANSIENT  # noqa: E402 - direct script invocation needs the repo root on sys.path

DEFAULT_MAX_ATTEMPTS = 3
DEFAULT_ATTEMPT_TIMEOUT_SECONDS = 30 * 60.0
DEFAULT_RETRY_WAIT_SECONDS = 10 * 60.0
DEFAULT_KILL_GRACE_SECONDS = 30.0
DEFAULT_BUDGET_SECONDS = 45 * 60.0
DEFAULT_MIN_ATTEMPT_SECONDS = 5 * 60.0

EXIT_USAGE = 2
EXIT_ATTEMPT_TIMED_OUT = 124
EXIT_COMMAND_NOT_STARTED = 127

BACKUP_SUFFIX = ".cached"
STOP_SIGNALS = (signal.SIGINT, signal.SIGTERM)
SQLITE_SIDECAR_SUFFIXES = ("-journal", "-wal", "-shm")

@dataclass(frozen=True)
class Limits:
    """How many attempts the rebuild gets and how long each one may take."""

    max_attempts: int = DEFAULT_MAX_ATTEMPTS
    attempt_timeout: float = DEFAULT_ATTEMPT_TIMEOUT_SECONDS
    retry_wait: float = DEFAULT_RETRY_WAIT_SECONDS
    kill_grace: float = DEFAULT_KILL_GRACE_SECONDS
    budget: float = DEFAULT_BUDGET_SECONDS
    min_attempt: float = DEFAULT_MIN_ATTEMPT_SECONDS

    def worst_case_seconds(self) -> float:
        """Longest the ``rebuild`` step can run: every attempt killed late, every wait taken."""
        unbounded = (
            self.max_attempts * (self.attempt_timeout + self.kill_grace)
            + (self.max_attempts - 1) * self.retry_wait
        )
        return min(unbounded, self.budget + self.kill_grace)

def limits_from_environment(environ: Mapping[str, str]) -> Limits:
    """Read the limits, falling back to the defaults for unset or empty variables."""

    def number(name: str, default: float, minimum: float) -> float:
        text = environ.get(name, "").strip()
        if not text:
            return default
        try:
            value = float(text)
        except ValueError:
            value = math.nan
        if not minimum <= value < math.inf:
            raise ValueError(f"{name} must be a number of at least {minimum:g}, got {text!r}")
        return value

    attempts = number("REBUILD_MAX_ATTEMPTS", DEFAULT_MAX_ATTEMPTS, 1)
    if attempts != int(attempts):
        raise ValueError(f"REBUILD_MAX_ATTEMPTS must be a whole number, got {attempts:g}")
    return Limits(
        max_attempts=int(attempts),
        attempt_timeout=number("REBUILD_ATTEMPT_TIMEOUT_SECONDS", DEFAULT_ATTEMPT_TIMEOUT_SECONDS, 0.001),
        retry_wait=number("REBUILD_RETRY_WAIT_SECONDS", DEFAULT_RETRY_WAIT_SECONDS, 0),
        kill_grace=number("REBUILD_KILL_GRACE_SECONDS", DEFAULT_KILL_GRACE_SECONDS, 0),
        budget=number("REBUILD_BUDGET_SECONDS", DEFAULT_BUDGET_SECONDS, 0.001),
        min_attempt=number("REBUILD_MIN_ATTEMPT_SECONDS", DEFAULT_MIN_ATTEMPT_SECONDS, 0.001),
    )

def backup_path(database: Path) -> Path:
    return database.with_name(database.name + BACKUP_SUFFIX)

def run_attempt(command: Sequence[str], timeout: float, kill_grace: float) -> int | None:
    """Run one attempt and return its exit code, or ``None`` when the timeout killed it."""
    process = subprocess.Popen(list(command))
    try:
        return process.wait(timeout=timeout)
    except subprocess.TimeoutExpired:
        process.terminate()
        try:
            process.wait(timeout=kill_grace)
        except subprocess.TimeoutExpired:
            process.kill()
            process.wait()
        return None
    finally:
        if process.poll() is None:
            process.kill()
            process.wait()

@dataclass(frozen=True)
class LagCheck:
    """Give up before the first attempt when Wikidata reports more lag than ``limit`` seconds."""

    limit: float
    read: Callable[[], wikidata_lag.LagReading] = wikidata_lag.read_lag

def rebuild(
    database: Path,
    command: Sequence[str],
    limits: Limits,
    clock: Callable[[], float] = time.monotonic,
    schema_cache: bool = False,
    lag_check: LagCheck | None = None,
    skip_when_refreshed_within: float | None = None,
    now: Callable[[], datetime] = lambda: datetime.now(UTC),
) -> int:
    """Run the collector until it succeeds, fails for good, or runs out of attempts or budget."""
    if skip_when_refreshed_within is not None:
        last = rebuild_cache.refreshed_at(database)
        age = None if last is None else now() - last
        if age is not None and age < timedelta(hours=skip_when_refreshed_within):
            message = (
                f"Refresh skipped: the cached database was refreshed at {last:%Y-%m-%d %H:%M} UTC, "
                f"{age.total_seconds() / 3600:.1f} h ago, within the {skip_when_refreshed_within:g} h window"
            )
            _log(message)
            _summary(message)
            return EXIT_OK
    deadline = clock() + limits.budget
    database.parent.mkdir(parents=True, exist_ok=True)
    backup = backup_path(database)
    reuse = not schema_cache or rebuild_cache.compatible(database)
    if schema_cache and not reuse:
        rebuild_cache.install_reserve(backup)
    elif database.is_file():
        _copy_whole(database, backup)
    if schema_cache and not reuse:
        database.unlink(missing_ok=True)
        rebuild_cache.marker_path(database).unlink(missing_ok=True)
        shutil.rmtree(database.parent / "raw", ignore_errors=True)
        for suffix in SQLITE_SIDECAR_SUFFIXES:
            database.with_name(database.name + suffix).unlink(missing_ok=True)
        _log("No compatible schema cache; refreshing from an empty archive")

    if lag_check is not None:
        too_high = _lag_too_high(lag_check)
        if too_high:
            _summary(f"Refresh skipped: {too_high}")
            return _give_up(too_high, EXIT_TRANSIENT)

    for attempt in range(1, limits.max_attempts + 1):
        label = f"Rebuild attempt {attempt} of {limits.max_attempts}"
        left = deadline - clock() - limits.kill_grace
        if left < min(limits.min_attempt, limits.attempt_timeout):
            return _give_up(
                f"the {_duration(limits.budget)} refresh budget ran out before attempt {attempt}",
                EXIT_ATTEMPT_TIMED_OUT,
            )
        timeout = min(limits.attempt_timeout, left)
        _log(f"{label} ({_duration(timeout)} at most): {' '.join(command)}")
        try:
            code = run_attempt(command, timeout, limits.kill_grace)
        except OSError as error:
            return _give_up(f"the rebuild command could not start ({error})", EXIT_COMMAND_NOT_STARTED)
        if code == EXIT_OK:
            if schema_cache:
                rebuild_cache.write_marker(database, now())
            backup.unlink(missing_ok=True)
            _log(f"{label} refreshed the database")
            _output("refreshed", "true")
            return EXIT_OK
        if code is None:
            if timeout < limits.attempt_timeout:
                reason = (
                    f"attempt {attempt} reached the end of the {_duration(limits.budget)} "
                    "refresh budget and was stopped"
                )
            else:
                reason = f"attempt {attempt} passed its {_duration(limits.attempt_timeout)} timeout and was stopped"
            return _give_up(reason, EXIT_ATTEMPT_TIMED_OUT)
        if code != EXIT_TRANSIENT:
            kind = "a deterministic error" if code == EXIT_DETERMINISTIC else "an unexpected error"
            status = 128 - code if code < 0 else code
            return _give_up(f"attempt {attempt} ended in {kind} (exit {status})", status)
        if attempt < limits.max_attempts:
            left_after_wait = deadline - clock() - limits.retry_wait - limits.kill_grace
            if left_after_wait < min(limits.min_attempt, limits.attempt_timeout):
                return _give_up(
                    f"attempt {attempt} ended in a transient error (exit {code}) and the "
                    f"{_duration(limits.budget)} refresh budget leaves no room for another",
                    EXIT_TRANSIENT,
                )
            _log(
                f"{label} ended in a transient error (exit {code}); "
                f"retrying in {_duration(limits.retry_wait)}"
            )
            time.sleep(limits.retry_wait)
    return _give_up(
        f"all {limits.max_attempts} attempts ended in a transient error (exit {EXIT_TRANSIENT})",
        EXIT_TRANSIENT,
    )

def _lag_too_high(check: LagCheck) -> str | None:
    try:
        reading = check.read()
    except wikidata_lag.LagProbeError as error:
        message = f"Could not read the Wikidata lag ({error}); refreshing without the check"
        _log(message)
        _summary(message)
        return None
    source = f" ({reading.kind} on {reading.host})" if reading.kind and reading.host else ""
    if reading.lag > check.limit:
        return (
            f"Wikidata reported {reading.lag:g} s of lag{source} before the first attempt, "
            f"above the {check.limit:g} s limit; the refresh waits for the next run"
        )
    message = f"Wikidata reported {reading.lag:g} s of lag{source}, within the {check.limit:g} s limit; refreshing"
    _log(message)
    _summary(message)
    return None

def _copy_whole(source: Path, target: Path) -> None:
    partial = target.with_name(target.name + ".tmp")
    target.unlink(missing_ok=True)
    try:
        shutil.copyfile(source, partial)
        os.replace(partial, target)
    finally:
        partial.unlink(missing_ok=True)

def restore_cache(database: Path, raw_dir: Path, reason: str) -> int:
    """Put the cached database back after a rebuild that did not finish."""
    backup = backup_path(database)
    if not backup.is_file():
        workflow_commands.error("Rebuild failed and no cached database is available")
        return 1
    removed = _delete_files_newer_than(raw_dir, backup.stat().st_mtime_ns)
    for suffix in SQLITE_SIDECAR_SUFFIXES:
        database.with_name(database.name + suffix).unlink(missing_ok=True)
    os.replace(backup, database)
    _log(f"Restored {database} from the cached copy; deleted {removed} raw snapshots of the failed rebuild")
    cause = f"Rebuild failed: {reason}" if reason else "Rebuild did not finish"
    workflow_commands.warning(f"{cause}; puzzles use the cached database", title="Database not refreshed")
    return EXIT_OK

def _delete_files_newer_than(directory: Path, mtime_ns: int) -> int:
    removed = 0
    if not directory.is_dir():
        return removed
    for folder, _subfolders, names in os.walk(directory):
        for name in names:
            path = Path(folder, name)
            if not path.is_symlink() and path.stat().st_mtime_ns > mtime_ns:
                path.unlink()
                removed += 1
    return removed

def _stop_attempt_on_signals() -> None:

    def handler(signum: int, _frame: object) -> None:
        name = signal.Signals(signum).name
        os.write(1, f"Rebuild stopped by {name}; killing the running attempt\n".encode())
        raise SystemExit(128 + signum)

    for stop_signal in STOP_SIGNALS:
        signal.signal(stop_signal, handler)

def _give_up(reason: str, code: int) -> int:
    _log(f"Rebuild failed: {reason}")
    _output("failure", reason)
    return code

def _output(name: str, value: str) -> None:
    output = os.environ.get("GITHUB_OUTPUT")
    if output:
        with open(output, "a", encoding="utf-8") as handle:
            handle.write(f"{name}={' '.join(value.split())}\n")

def _summary(line: str) -> None:
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write(f"{' '.join(line.split())}\n\n")

def _duration(seconds: float) -> str:
    minutes = seconds / 60
    return f"{minutes:g} min" if minutes >= 1 and minutes == int(minutes) else f"{seconds:g} s"

def _log(message: str) -> None:
    print(message, flush=True)

def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Rebuild the database in bounded attempts, or restore its cached copy."
    )
    commands = parser.add_subparsers(dest="action", required=True)
    run = commands.add_parser(
        "rebuild", help="Run the collector command given after -- until it succeeds or fails for good"
    )
    run.add_argument(
        "--schema-cache", action="store_true",
        help="Invalidate reuse on schema changes and keep an offline publication reserve",
    )
    run.add_argument("--database", type=Path, required=True, help="Database the collector rebuilds")
    run.add_argument(
        "--lag-limit", type=_non_negative, metavar="SECONDS",
        help="Skip the refresh when Wikidata reports more lag than this before the first attempt",
    )
    run.add_argument(
        "--skip-when-refreshed-within", type=_non_negative, metavar="HOURS",
        help="Do nothing when the schema marker records a refresh less than HOURS ago",
    )
    restore = commands.add_parser(
        "restore-cache", help="Put the cached database back after a failed rebuild"
    )
    restore.add_argument("--database", type=Path, required=True, help="Database to restore")
    restore.add_argument(
        "--raw-dir", type=Path,
        help="Snapshot directory; defaults to a raw directory beside the database",
    )
    restore.add_argument(
        "--reason", default=os.environ.get("REBUILD_FAILURE", ""),
        help="Why the rebuild failed, for the warning (default: $REBUILD_FAILURE)",
    )
    return parser

def _non_negative(text: str) -> float:
    try:
        value = float(text)
    except ValueError:
        value = math.nan
    if not 0 <= value < math.inf:
        raise argparse.ArgumentTypeError(f"expected a number of at least 0, got {text!r}")
    return value

def main(argv: Sequence[str] | None = None) -> int:
    arguments = list(sys.argv[1:] if argv is None else argv)
    command: list[str] = []
    if "--" in arguments:
        split = arguments.index("--")
        arguments, command = arguments[:split], arguments[split + 1:]
    parser = build_parser()
    args = parser.parse_args(arguments)
    if args.action == "restore-cache":
        if command:
            parser.error("restore-cache takes no command")
        return restore_cache(args.database, args.raw_dir or args.database.parent / "raw", args.reason)
    if not command:
        parser.error("rebuild needs the collector command after --")
    if args.skip_when_refreshed_within is not None and not args.schema_cache:
        parser.error("--skip-when-refreshed-within reads the schema marker and needs --schema-cache")
    try:
        limits = limits_from_environment(os.environ)
    except ValueError as error:
        workflow_commands.error(str(error), stream=sys.stderr)
        return EXIT_USAGE
    _stop_attempt_on_signals()
    return rebuild(
        args.database,
        command,
        limits,
        schema_cache=args.schema_cache,
        lag_check=None if args.lag_limit is None else LagCheck(args.lag_limit),
        skip_when_refreshed_within=args.skip_when_refreshed_within,
    )

if __name__ == "__main__":
    raise SystemExit(main())
