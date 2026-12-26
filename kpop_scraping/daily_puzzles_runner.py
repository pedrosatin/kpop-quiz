"""Unified daily puzzle generation and publishing runner.

Deterministically generates and atomically publishes the daily K-pop puzzle games:
1. Daily bilingual quiz sessions (and session.pt-BR.json, session.en.json)
2. Intersection grid (grid.daily.json)
3. Connections puzzle (connections.daily.json, with connections.<date>.json)
4. Name guess puzzle (name-guess.daily.json)
5. Word search puzzle (word-search.daily.json)
6. Timeline puzzle (timeline.daily.json)
7. Group code pilot (code-groups.daily.json)
8. Crossword (crossword.daily.json, with crossword-publication.<date>.json)
9. Strands (strands.daily.json)

Failure policy (partial publish): each game is generated and validated on
its own, and a failure of any kind (``MemoryError`` included) leaves only
that game out of the day. The other games still publish, the set carries
``daily-set.json`` with the reason for each absent game (see ``daily_set``),
and the runner result records the absence in ``<game>_skipped``. The run
fails only when no game of the reference day could be generated. A failure
of the next day's set, published ahead under ``next/``, never takes the
reference day down with it.

The grid is the one game that may stand in with an earlier artifact: when
generation fails, the previous grid is kept if it still validates. The
group code pilot never reuses a previous day's artifact, because the puzzle
is date-derived and a stale sequence would contradict the day's identity.

The crossword never reuses an earlier board either. It cannot repeat a group
of the day before, so each set also carries a durable record of what its day
published (see ``crossword_publication``), and a day is generated from the
confirmed record of the previous one. A day without that record, a fact base
that cannot be read, or a generator that fails publishes no board: the
record says ``omitted`` and the page tells the player there is no crossword
that day. An exhausted generator still publishes its ``status: omitted``
artifact, so the page knows the day was omitted rather than late.

Every Connections board also goes out as ``connections.<date>.json``. The
copies accumulate in the main data directory, like the grid and crossword
records, and the archive of past days serves each one after its day. A set
published before the copies existed gets the copy of its own day when a run
keeps or promotes it; earlier days are not rebuilt.
"""

from __future__ import annotations

import contextlib
import json
import os
import shutil
import sqlite3
import sys
import tempfile
from datetime import date, timedelta
from pathlib import Path
from typing import Any
from collections.abc import Callable

from .code_groups_cli import generate as generate_code_groups_puzzle
from .code_groups_cli import validate as validate_code_groups_puzzle
from .connections_generator import (
    AmbiguousPartitionError,
    generate_connections_puzzle,
    validate_connections_partition_unique,
)
from .connections_schema import validate_connections_puzzle, write_connections_puzzle_atomic
from .crossword_daily import generate as generate_daily_crossword
from .crossword_daily import validate as validate_daily_crossword
from .crossword_daily import validate_published as validate_published_crossword
from .crossword_daily_repository import read_base as read_crossword_base
from .crossword_publication import (
    confirmed_record as confirmed_crossword_record,
    context_for as crossword_context_for,
    omission_record as crossword_omission_record,
    read_record as read_crossword_record,
    record_from_artifact as crossword_record_from_artifact,
    verify_history as verify_crossword_history,
    write_record as write_crossword_record,
)
from .daily_set import (
    DAILY_SET_FILENAME,
    GAMES,
    daily_set,
    note_omission,
    omission_reason,
    public_omission_reason,
    read_daily_set,
    single_line,
    write_daily_set,
)
from .evidence import EVIDENCE_RULES_VERSION
from .grid_generator import generate_daily_grid, grid_incompatibility
from .grid_publication import publication, read_publication, write_publication
from .grid_schema import validate_intersection_grid, write_intersection_grid_atomic
from .name_guess_generator import generate_name_guess_puzzle
from .name_guess_schema import validate_name_guess_puzzle, write_name_guess_puzzle_atomic
from .strands_generator import generate_strands_puzzle
from .strands_schema import validate_strands_puzzle, write_strands_puzzle_atomic
from .quiz_catalog import (
    build_catalog,
    build_catalog_manifest,
    catalog_coverage_lines,
    publish_catalog,
    remove_catalog,
)
from .quiz_generator import QuizConfig, generate_dataset, generate_dataset_pair
from .quiz_session import create_session
from .quiz_schema import validate_session, write_json_atomic
from .quiz_utils import reference_date_today
from .timeline_generator import generate_timeline_puzzle
from .timeline_schema import validate_timeline_puzzle, write_timeline_puzzle_atomic
from .web_publish import (
    ARCHIVE_BOARD_GAMES,
    CODE_GROUPS_DAILY_FILENAME,
    CONNECTIONS_DAILY_FILENAME,
    CROSSWORD_DAILY_FILENAME,
    DAILY_GAME_FILES,
    DAILY_SET_FILES,
    DIFFICULTIES,
    GRID_DAILY_FILENAME,
    LOCALES,
    MANIFEST_FILENAME,
    NAME_GUESS_DAILY_FILENAME,
    STRANDS_DAILY_FILENAME,
    TIMELINE_DAILY_FILENAME,
    WORD_SEARCH_DAILY_FILENAME,
    archive_board_filename,
    create_daily_sessions,
    create_decade_sessions,
    parse_daily_date,
    publish,
    validate_quiz_sessions,
    verify_artifacts,
)
from .word_search_generator import generate_word_search_puzzle_with_fallback
from .word_search_schema import validate_word_search_puzzle, write_word_search_puzzle_atomic

NEXT_DIRNAME = "next"
CROSSWORD_SEED = "kpop-crossword-daily"
MISSING_CROSSWORD_HISTORY = "missing previous-day crossword history"

def evidence_rules_versions(connection: sqlite3.Connection) -> dict[str, str | None]:
    """Return the evidence rules version of the code and of the database's facts.

    The database's version is the one the last completed fact run recorded.
    It is ``None`` when that run predates the record (migration 11), when the
    database has no completed fact run, and when it predates the column.
    The cron opens the database read-only and never migrates it, and the
    database it restores from the cache may be that old.
    """
    try:
        row = connection.execute(
            """
            SELECT evidence_rules_version FROM fact_runs
            WHERE status = 'completed'
            ORDER BY completed_at DESC, id DESC
            LIMIT 1
            """
        ).fetchone()
    except sqlite3.OperationalError as exc:
        if "no such" not in str(exc):
            raise
        row = None
    return {"code": EVIDENCE_RULES_VERSION, "database": row[0] if row else None}

def get_reference_date(date_val: str | date | None = None) -> str:
    """Return ISO YYYY-MM-DD date string. Default to today in America/Sao_Paulo."""
    if date_val is None:
        return reference_date_today()
    if isinstance(date_val, date):
        return date_val.isoformat()
    return parse_daily_date(date_val)

def _quiz_sessions(
    dataset: dict[str, Any], iso_date: str, base_seed: str, timer_seconds: int | None
) -> dict[str, dict[str, Any]]:
    base_sessions = {
        f"{locale}.{difficulty}": create_session(
            dataset,
            QuizConfig(locale, base_seed, play_mode=difficulty, timer_seconds=timer_seconds),
            dataset_validated=True,
        )
        for locale in LOCALES
        for difficulty in DIFFICULTIES
    }
    return {
        **base_sessions,
        **create_daily_sessions(dataset, iso_date, timer_seconds, dataset_validated=True),
        **create_decade_sessions(dataset, base_seed, timer_seconds, dataset_validated=True),
    }

def _generate_quiz(
    connection: sqlite3.Connection,
    iso_date: str,
    base_seed: str,
    timer_seconds: int | None,
    related_clues: bool,
) -> dict[str, Any]:
    if related_clues:
        (dataset, _), (enriched_dataset, _) = generate_dataset_pair(connection)
    else:
        dataset, _ = generate_dataset(connection)
        enriched_dataset = None
    sessions = _quiz_sessions(dataset, iso_date, base_seed, timer_seconds)
    enriched_sessions = None
    if enriched_dataset is not None:
        enriched_sessions = _quiz_sessions(enriched_dataset, iso_date, base_seed, timer_seconds)
    validate_quiz_sessions(sessions, enriched_sessions)
    return {
        "dataset": dataset,
        "enriched_dataset": enriched_dataset,
        "sessions": sessions,
        "enriched_sessions": enriched_sessions,
    }

def _isolated(
    game: str, iso_date: str, produce: Callable[[], Any]
) -> tuple[Any, Exception | None]:
    try:
        return produce(), None
    except Exception as exc:  # noqa: BLE001  # isolate each game generator so others still publish
        sys.stderr.write(f"Daily {game} not generated for {iso_date}: {omission_reason(exc)}\n")
        return None, exc

def _checked(artifact: dict[str, Any], validate: Callable[[dict[str, Any]], None]) -> dict[str, Any]:
    validate(artifact)
    return artifact

def generate_daily_puzzles(
    connection: sqlite3.Connection,
    reference_date: str | date | None = None,
    base_seed: str = "web-launch-v1",
    timer_seconds: int | None = None,
    related_clues: bool = False,
    crossword_previous: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Deterministically generate the daily puzzles for reference_date.

    The quiz sessions always come out without related decade clues: those are
    the ones the v2 manifest lists, and a client released before the clues
    existed rejects a session that carries one. With ``related_clues`` the
    result also carries ``enriched_sessions``, the same sessions with the
    clues added, which are published under ``manifest-v3.json``.

    Each game is generated and validated on its own (see ``_isolated``).
    A game that fails comes back as None, and ``omitted`` maps its name
    (``daily_set.GAMES``) to the reason, and ``omitted_public`` to the
    short reason the public record gets; the day publishes without it
    (partial publish policy, see the module docstring). The crossword is
    generated from ``crossword_previous``, the history context of the
    confirmed day before; None means that history is missing, and the day
    omits its crossword. The returned ``crossword_record`` always says what
    the day publishes.
    """
    iso_date = get_reference_date(reference_date)
    ref_date = date.fromisoformat(iso_date)

    connection.row_factory = sqlite3.Row
    omitted: dict[str, str] = {}
    omitted_public: dict[str, str] = {}

    def generate(game: str, produce: Callable[[], Any]) -> Any:
        artifact, error = _isolated(game, iso_date, produce)
        if error is not None:
            omitted[game] = omission_reason(error)
            omitted_public[game] = public_omission_reason(error)
        return artifact

    quiz = generate(
        "quiz",
        lambda: _generate_quiz(connection, iso_date, base_seed, timer_seconds, related_clues),
    ) or {}

    grid = generate(
        "grid",
        lambda: _checked(generate_daily_grid(connection, reference_date=ref_date), validate_intersection_grid),
    )

    connections = generate("connections", lambda: _checked(
        generate_connections_puzzle(
            connection, seed=f"kpop-connections-daily-{iso_date}", reference_date=ref_date
        ),
        validate_connections_puzzle,
    ))

    name_guess = generate("name-guess", lambda: _checked(
        generate_name_guess_puzzle(
            connection, seed=f"kpop-guess-daily-{iso_date}", reference_date=ref_date
        ),
        validate_name_guess_puzzle,
    ))

    word_search, word_search_fallback = generate("word-search", lambda: _word_search(
        connection, iso_date, ref_date
    )) or (None, None)

    timeline = generate("timeline", lambda: _checked(
        generate_timeline_puzzle(
            connection, reference_date=ref_date, seed=f"kpop-timeline-daily-{iso_date}"
        ),
        validate_timeline_puzzle,
    ))

    code_groups = generate("code-groups", lambda: _checked(
        generate_code_groups_puzzle(
            connection, seed=f"kpop-code-groups-daily-{iso_date}", reference_date=ref_date
        ),
        validate_code_groups_puzzle,
    ))

    crossword, crossword_record, crossword_public = _generate_crossword(
        connection, iso_date, crossword_previous
    )
    if crossword_public is not None:
        omitted_public["crossword"] = crossword_public

    strands = generate("strands", lambda: _checked(
        generate_strands_puzzle(
            connection, seed=f"kpop-strands-daily-{iso_date}", reference_date=ref_date
        ),
        validate_strands_puzzle,
    ))

    sessions = quiz.get("sessions")
    return {
        "reference_date": iso_date,
        "dataset_version": quiz["dataset"]["dataset_version"] if quiz else None,
        "sessions": sessions,
        "enriched_sessions": quiz.get("enriched_sessions"),
        "dataset": quiz.get("dataset"),
        "enriched_dataset": quiz.get("enriched_dataset"),
        "session_pt_br": sessions["daily.pt-BR.standard"] if sessions else None,
        "session_en": sessions["daily.en.standard"] if sessions else None,
        "grid": grid,
        "connections": connections,
        "name_guess": name_guess,
        "word_search": word_search,
        "word_search_fallback": (
            word_search_fallback._asdict() if word_search_fallback is not None else None
        ),
        "timeline": timeline,
        "code_groups": code_groups,
        "crossword": crossword,
        "crossword_record": crossword_record,
        "strands": strands,
        "omitted": omitted,
        "omitted_public": omitted_public,
    }

def _word_search(
    connection: sqlite3.Connection, iso_date: str, ref_date: date
) -> tuple[dict[str, Any], Any]:
    word_search, fallback = generate_word_search_puzzle_with_fallback(
        connection, seed=f"kpop-word-search-daily-{iso_date}", reference_date=ref_date
    )
    validate_word_search_puzzle(word_search)
    if fallback is not None:
        sys.stderr.write(
            f"Word search theme {fallback.requested_theme_id} could not be "
            f"placed for {iso_date}; published theme {fallback.used_theme_id} "
            f"(tried and abandoned: {', '.join(fallback.failed_theme_ids)})\n"
        )
    return word_search, fallback

def _generate_crossword(
    connection: sqlite3.Connection, iso_date: str, previous: dict[str, Any] | None
) -> tuple[dict[str, Any] | None, dict[str, Any], str | None]:
    if previous is None:
        sys.stderr.write(
            f"Daily crossword not generated for {iso_date}: {MISSING_CROSSWORD_HISTORY}\n"
        )
        return None, crossword_omission_record(iso_date, MISSING_CROSSWORD_HISTORY), MISSING_CROSSWORD_HISTORY
    try:
        base = read_crossword_base(connection)
        artifact = generate_daily_crossword(base, iso_date, CROSSWORD_SEED, previous)
        validate_daily_crossword(artifact, base)
        if artifact["previous"] != previous:
            raise ValueError("crossword history differs from the confirmed previous day")
    except Exception as exc:  # noqa: BLE001  # isolate crossword failure from other daily games
        sys.stderr.write(f"Daily crossword generation failed for {iso_date}: {omission_reason(exc)}\n")
        public = (
            f"generation failed: {single_line(str(exc))}"
            if isinstance(exc, (ValueError, sqlite3.Error))
            else public_omission_reason(exc)
        )
        return None, crossword_omission_record(iso_date, public), public_omission_reason(exc)
    return artifact, crossword_record_from_artifact(artifact), None

class NoGamePublishedError(ValueError):
    """Every game of a day failed; there is no set to publish."""

SKIPPED_KEYS = {
    "quiz": "quiz_skipped",
    "connections": "connections_skipped",
    "name-guess": "name_guess_skipped",
    "word-search": "word_search_skipped",
    "timeline": "timeline_skipped",
}

def publish_daily_puzzles(
    output_dir: Path,
    puzzles: dict[str, Any],
    dry_run: bool = False,
    previous_grid: Path | None = None,
    prune: bool = False,
    connection: sqlite3.Connection | None = None,
) -> dict[str, Any]:
    """Publish generated puzzles to output_dir with atomic writes and schema verification.

    Partial publish policy: a game ``generate_daily_puzzles`` could not
    produce is left out of the set, its file is removed from output_dir, and
    ``daily-set.json`` records why (see ``daily_set``). The result says so in
    ``<game>_skipped``. Raises ``NoGamePublishedError`` before writing
    anything when no game was generated for the day.

    ``previous_grid`` is the grid reused when generation fails, as long as its
    content still passes validation; it defaults to the one already in
    output_dir. When it is missing or invalid, the day publishes without
    ``grid.daily.json`` and the result records why in ``grid_skipped``.
    With ``connection``, the previous grid must also still satisfy the
    current eligibility policy for its answers, not only the schema.
    The group code pilot never reuses an earlier artifact: the day publishes
    without ``code-groups.daily.json`` and ``code_groups_skipped`` says why.
    Strands follows the same rule: a solver miss omits ``strands.daily.json``
    and ``strands_skipped`` records the reason.
    With ``prune``, game files outside the new set are removed. Publication
    history remains available to reject cached artifacts from earlier days.
    """
    output_dir = Path(output_dir)
    if not dry_run:
        _guard_publication_date(output_dir, puzzles["reference_date"], unreadable_is_empty=prune)
    previous_grid = previous_grid or output_dir / GRID_DAILY_FILENAME
    errors = puzzles.get("omitted", {})
    crossword = puzzles.get("crossword")
    generated = [
        puzzles["sessions"], puzzles["grid"], puzzles["connections"], puzzles["name_guess"],
        puzzles["word_search"], puzzles["timeline"], puzzles["code_groups"],
        crossword if crossword is not None and crossword["status"] == "ready" else None,
        puzzles.get("strands"),
    ]
    if all(artifact is None for artifact in generated):
        raise NoGamePublishedError(
            f"No game could be generated for {puzzles['reference_date']}: "
            + "; ".join(f"{game}: {reason}" for game, reason in errors.items())
        )

    with tempfile.TemporaryDirectory(prefix="daily_puzzles_stage_") as temp_dir_str:
        staging_dir = Path(temp_dir_str)

        publish(
            staging_dir,
            puzzles["sessions"],
            grid=puzzles["grid"],
            connections=puzzles["connections"],
            name_guess=puzzles["name_guess"],
            word_search=puzzles["word_search"],
            timeline=puzzles["timeline"],
            code_groups=puzzles["code_groups"],
            enriched_sessions=puzzles.get("enriched_sessions"),
            crossword=crossword,
            strands=puzzles.get("strands"),
        )
        crossword_record = puzzles.get("crossword_record")
        if crossword_record is not None:
            write_crossword_record(staging_dir, crossword_record)
        grid_skipped = None
        if puzzles["grid"] is None:
            previous_invalid = _invalid_grid_reason(previous_grid, connection)
            if previous_invalid is None and previous_grid.is_file():
                shutil.copyfile(previous_grid, staging_dir / GRID_DAILY_FILENAME)
                reused = json.loads(
                    (staging_dir / GRID_DAILY_FILENAME).read_text(encoding="utf-8")
                )
                sync_dated_archive_board(
                    staging_dir, "grid", reused["reference_date"]
                )
            else:
                grid_skipped = {
                    "error": errors.get("grid") or "unknown error",
                    "previous_invalid": previous_invalid,
                }
        if puzzles["sessions"] is not None:
            write_json_atomic(staging_dir / "session.pt-BR.json", puzzles["session_pt_br"], validate_session)
            write_json_atomic(staging_dir / "session.en.json", puzzles["session_en"], validate_session)

        code_groups_skipped = (
            {"error": errors.get("code-groups") or "unknown error"}
            if puzzles["code_groups"] is None
            else None
        )
        strands_skipped = (
            {"error": errors.get("strands") or "unknown error"}
            if puzzles.get("strands") is None
            else None
        )
        write_daily_set(staging_dir, daily_set(
            puzzles["reference_date"],
            _omitted_games(staging_dir, puzzles.get("omitted_public", {})),
        ))

        verify_artifacts(staging_dir, require_grid=False, require_code_groups=False)

        published_grid = puzzles["grid"]
        grid_reused = None
        if published_grid is None and grid_skipped is None:
            published_grid = json.loads((staging_dir / GRID_DAILY_FILENAME).read_text(encoding="utf-8"))
            grid_reused = {
                "reference_date": published_grid.get("reference_date"),
                "error": errors.get("grid") or "unknown error",
            }
        day = puzzles["reference_date"]
        previous_publication = read_publication(output_dir, day)
        rejected_id = None
        if previous_grid.is_file() and _invalid_grid_reason(previous_grid, connection):
            try:
                old = json.loads(previous_grid.read_text(encoding="utf-8"))
                validate_intersection_grid(old)
            except (OSError, ValueError):
                old = None
            if old is not None:
                if not dry_run:
                    _reject_grid_origin(previous_grid.parent, old)
                if old["reference_date"] == day:
                    rejected_id = old["grid_id"]
                    previous_publication = read_publication(output_dir, day)
        write_publication(staging_dir, publication(day, published_grid, previous_publication, rejected_id))
        result = {
            "reference_date": puzzles["reference_date"],
            "dataset_version": puzzles["dataset_version"],
            "grid_id": published_grid["grid_id"] if published_grid is not None else None,
            "grid_reused": grid_reused,
            "grid_skipped": grid_skipped,
            "connections_id": _board_id(puzzles["connections"]),
            "name_guess_id": _board_id(puzzles["name_guess"]),
            "word_search_id": _board_id(puzzles["word_search"]),
            "word_search_fallback": puzzles.get("word_search_fallback"),
            "timeline_id": _board_id(puzzles["timeline"]),
            "code_groups_id": _board_id(puzzles["code_groups"]),
            "code_groups_skipped": code_groups_skipped,
            "strands_id": _board_id(puzzles.get("strands")),
            "strands_skipped": strands_skipped,
            **{
                key: {"error": errors[game]} if game in errors else None
                for game, key in SKIPPED_KEYS.items()
            },
            **_crossword_result(crossword, crossword_record),
            "related_clues": puzzles.get("enriched_sessions") is not None,
            "dry_run": dry_run,
            "output_dir": str(output_dir),
            "published_files": [p.name for p in sorted(staging_dir.glob("*.json"))],
        }
        if dry_run:
            return result

        _install_files(staging_dir, output_dir, prune=prune)
        _sync_day_archive_boards(output_dir, puzzles["reference_date"])

        verify_artifacts(output_dir, require_grid=False, require_code_groups=False)
        return result

def _board_id(artifact: dict[str, Any] | None) -> str | None:
    return artifact["puzzle_id"] if artifact is not None else None

def _omitted_games(staging_dir: Path, errors: dict[str, str]) -> dict[str, str]:
    return {
        game: single_line(errors.get(game) or "not generated")
        for game in GAMES
        if not (staging_dir / DAILY_GAME_FILES[game]).is_file()
    }

def declared_board_swaps(result: dict[str, Any]) -> list[dict[str, str]]:
    """Boards of the day that a kept or promoted run replaced on purpose.

    The board swap gate (``board_swap_gate``) accepts these and refuses any
    other change to a date already published.
    """
    day = result["reference_date"]
    swaps = []
    grid = result.get("grid_revalidated")
    if grid:
        swaps.append({
            "game": "grid", "date": day,
            "reason": f"grid {grid['previous_grid_id']} {grid['action']}: {grid['reason']}",
        })
    crossword = result.get("crossword_confirmed")
    if crossword and crossword["action"] != "recorded":
        swaps.append({
            "game": "crossword", "date": day,
            "reason": (
                f"crossword {crossword['previous_dataset_version']} {crossword['action']}: "
                f"{crossword['reason']}"
            ),
        })
    return swaps

def _crossword_result(
    artifact: dict[str, Any] | None, record: dict[str, Any] | None
) -> dict[str, Any]:
    ready = artifact is not None and artifact["status"] == "ready"
    return {
        "crossword_id": artifact["dataset_version"] if ready else None,
        "crossword_skipped": (
            None
            if ready or record is None
            else {
                "reason": record["reason"] or "set published before the daily crossword",
                "state": record["state"],
            }
        ),
        "crossword_record": record,
    }

def _invalid_grid_reason(grid_path: Path, connection: sqlite3.Connection | None = None) -> str | None:
    if not grid_path.is_file():
        return None
    try:
        grid = json.loads(grid_path.read_text(encoding="utf-8"))
        validate_intersection_grid(grid)
    except (OSError, ValueError) as exc:
        return str(exc)
    return grid_incompatibility(connection, grid) if connection is not None else None

def _reject_grid_origin(directory: Path, grid: dict) -> None:
    day = grid["reference_date"]
    previous = read_publication(directory, day)
    accepted = None
    if previous and previous["grid_id"] not in (None, grid["grid_id"]):
        accepted = dict(grid_id=previous["grid_id"], reference_date=previous["grid_reference_date"])
    write_publication(directory, publication(day, accepted, previous, grid["grid_id"]))

def _install_publication(source: Path, directory: Path) -> None:
    day = source.name.removeprefix("grid-publication.").removesuffix(".json")
    try:
        incoming = read_publication(source.parent, day)
        previous = read_publication(directory, day)
    except ValueError:
        return
    if previous and incoming["grid_id"] in previous["replaces"]:
        incoming = {**previous, "replaces": sorted(set(previous["replaces"] + incoming["replaces"]))}
    elif previous:
        incoming["replaces"] = sorted(set(previous["replaces"] + incoming["replaces"]))
    write_publication(directory, incoming)

def _revalidate_published_grid(
    output_dir: Path, reference_date: str, connection: sqlite3.Connection
) -> dict[str, Any] | None:
    grid_path = output_dir / GRID_DAILY_FILENAME
    reason = _invalid_grid_reason(grid_path, connection)
    if reason is None:
        return None
    previous_grid_id = None
    try:
        old = json.loads(grid_path.read_text(encoding="utf-8"))
        validate_intersection_grid(old)
    except (OSError, ValueError):
        old = None
    if old is not None:
        _reject_grid_origin(output_dir, old)
        previous_grid_id = old["grid_id"]
    previous_publication = read_publication(output_dir, reference_date)
    if not isinstance(previous_grid_id, str) or len(previous_grid_id) != 64:
        previous_grid_id = None
    tombstone = publication(reference_date, None, previous_publication, previous_grid_id)
    write_publication(output_dir, tombstone)
    outcome = {"reason": reason, "previous_grid_id": previous_grid_id}
    try:
        grid = generate_daily_grid(connection, reference_date=reference_date)
        validate_intersection_grid(grid)
    except Exception as exc:  # noqa: BLE001  # remove invalid grid and record omission without aborting
        grid_path.unlink()
        note_omission(
            output_dir, "grid", f"published grid no longer eligible; {public_omission_reason(exc)}"
        )
        return {**outcome, "action": "removed", "error": omission_reason(exc)}
    write_intersection_grid_atomic(grid_path, grid)
    write_publication(output_dir, publication(reference_date, grid, tombstone))
    return {**outcome, "action": "regenerated", "grid_id": grid["grid_id"]}

def _recover_installation(output_dir: Path) -> None:
    backup = output_dir.with_name(f".{output_dir.name}.publication-backup")
    if not backup.exists():
        return
    if not output_dir.exists():
        os.replace(backup, output_dir)
    else:
        shutil.rmtree(backup)

def _install_files(source_dir: Path, output_dir: Path, prune: bool = False) -> None:
    output_dir.parent.mkdir(parents=True, exist_ok=True)
    _recover_installation(output_dir)
    _recover_installation(output_dir / NEXT_DIRNAME)
    backup = output_dir.with_name(f".{output_dir.name}.publication-backup")
    with tempfile.TemporaryDirectory(
        prefix=f".{output_dir.name}.publication-stage-", dir=output_dir.parent,
    ) as folder:
        snapshot = Path(folder) / "snapshot"
        if output_dir.is_dir():
            shutil.copytree(output_dir, snapshot, ignore=shutil.ignore_patterns(
                ".*.publication-stage-*", ".*.publication-backup",
            ))
        else:
            snapshot.mkdir()
        _copy_files(source_dir, snapshot, prune)
        for optional in DAILY_SET_FILES:
            if not (source_dir / optional).is_file():
                (snapshot / optional).unlink(missing_ok=True)
        try:
            if output_dir.exists():
                os.replace(output_dir, backup)
            os.replace(snapshot, output_dir)
        except BaseException:
            _recover_installation(output_dir)
            raise
        _recover_installation(output_dir)

def _copy_files(source_dir: Path, output_dir: Path, prune: bool = False) -> None:
    output_dir.mkdir(parents=True, exist_ok=True)
    names = set()
    for source_file in sorted(source_dir.iterdir()):
        if not source_file.is_file():
            continue
        names.add(source_file.name)
        if source_file.name.startswith("grid-publication.") and (output_dir / source_file.name).is_file():
            _install_publication(source_file, output_dir)
            continue
        if source_file.name.startswith("crossword-publication."):
            write_crossword_record(output_dir, json.loads(source_file.read_text(encoding="utf-8")))
            continue
        target_path = output_dir / source_file.name
        descriptor, temp_path = tempfile.mkstemp(prefix=f".{source_file.name}.", dir=output_dir)
        try:
            with os.fdopen(descriptor, "wb") as dst, source_file.open("rb") as src:
                shutil.copyfileobj(src, dst)
                dst.flush()
                os.fsync(dst.fileno())
            os.replace(temp_path, target_path)
        except BaseException:
            with contextlib.suppress(FileNotFoundError):
                os.unlink(temp_path)
            raise
    if prune:
        for stale in output_dir.iterdir():
            if stale.is_file() and stale.name not in names and not stale.name.startswith(("grid-publication.", "crossword-publication.", "crossword-history.")):
                stale.unlink()

    dir_fd = os.open(output_dir, os.O_RDONLY)
    try:
        os.fsync(dir_fd)
    finally:
        os.close(dir_fd)

def _published_day(directory: Path, unreadable_is_empty: bool = False) -> str | None:
    _recover_installation(directory)
    if (directory / DAILY_SET_FILENAME).is_file():
        try:
            return read_daily_set(directory)["reference_date"]
        except ValueError as exc:
            if not unreadable_is_empty:
                raise
            sys.stderr.write(f"WARNING: {single_line(str(exc))}; treating {directory} as empty\n")
            return None
    try:
        payload = json.loads((directory / CONNECTIONS_DAILY_FILENAME).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    value = payload.get("reference_date") if isinstance(payload, dict) else None
    return value if isinstance(value, str) else None

def _guard_publication_date(
    output_dir: Path, reference_date: str, unreadable_is_empty: bool = False
) -> None:
    published = _published_day(output_dir, unreadable_is_empty)
    if published is not None and date.fromisoformat(published) > date.fromisoformat(reference_date):
        raise ValueError(f"Cannot publish {reference_date} over newer published day {published}")

def _published_result(output_dir: Path, reference_date: str, **flags: Any) -> dict[str, Any]:
    def read(name: str) -> dict[str, Any] | None:
        path = output_dir / name
        return json.loads(path.read_text(encoding="utf-8")) if path.is_file() else None

    day_set = read_daily_set(output_dir)
    reasons = day_set["omitted"] if day_set is not None else {}
    grid = read(GRID_DAILY_FILENAME)
    grid_skipped = (
        {"error": None, "previous_invalid": None, "published_without_grid": True}
        if grid is None
        else None
    )
    code_groups = read(CODE_GROUPS_DAILY_FILENAME)
    strands = read(STRANDS_DAILY_FILENAME)
    manifest = read(MANIFEST_FILENAME)
    skipped = {
        key: (
            {"error": reasons.get(game), "published_without": True}
            if read(DAILY_GAME_FILES[game]) is None
            else None
        )
        for game, key in SKIPPED_KEYS.items()
    }
    return {
        "reference_date": reference_date,
        "dataset_version": manifest["dataset_version"] if manifest is not None else None,
        "grid_id": grid["grid_id"] if grid is not None else None,
        "grid_reused": None,
        "grid_skipped": grid_skipped,
        "connections_id": _board_id(read(CONNECTIONS_DAILY_FILENAME)),
        "name_guess_id": _board_id(read(NAME_GUESS_DAILY_FILENAME)),
        "word_search_id": _board_id(read(WORD_SEARCH_DAILY_FILENAME)),
        "timeline_id": _board_id(read(TIMELINE_DAILY_FILENAME)),
        "code_groups_id": _board_id(code_groups),
        "code_groups_skipped": (
            {"published_without_code_groups": True} if code_groups is None else None
        ),
        "strands_id": _board_id(strands),
        "strands_skipped": (
            {"published_without_strands": True} if strands is None else None
        ),
        **skipped,
        **_crossword_result(read(CROSSWORD_DAILY_FILENAME), read_crossword_record(output_dir, reference_date)),
        "dry_run": False,
        "output_dir": str(output_dir),
        **flags,
    }

def _archive_board_io() -> dict[str, tuple[Any, Any]]:
    return {
        "grid": (validate_intersection_grid, write_intersection_grid_atomic),
        "connections": (validate_connections_puzzle, write_connections_puzzle_atomic),
        "name-guess": (validate_name_guess_puzzle, write_name_guess_puzzle_atomic),
        "word-search": (validate_word_search_puzzle, write_word_search_puzzle_atomic),
        "timeline": (validate_timeline_puzzle, write_timeline_puzzle_atomic),
        "code-groups": (
            validate_code_groups_puzzle,
            lambda path, payload: write_json_atomic(path, payload, validate_code_groups_puzzle),
        ),
        "crossword": (
            validate_published_crossword,
            lambda path, payload: write_json_atomic(path, payload, validate_published_crossword),
        ),
        "strands": (validate_strands_puzzle, write_strands_puzzle_atomic),
    }

def sync_dated_archive_board(directory: Path, game: str, reference_date: str) -> None:
    """Rewrite or remove the dated archive copy so it matches the day's board.

    When ``<game>.daily.json`` is present, the dated ``<prefix>.<date>.json``
    is rewritten to the same payload. When the daily board is absent, the
    dated copy for ``reference_date`` is deleted.
    """
    root = Path(directory)
    validate, write = _archive_board_io()[game]
    daily = root / DAILY_GAME_FILES[game]
    dated = root / archive_board_filename(game, reference_date)
    if not daily.is_file():
        dated.unlink(missing_ok=True)
        return
    puzzle = json.loads(daily.read_text(encoding="utf-8"))
    validate(puzzle)
    if puzzle["reference_date"] != reference_date:
        raise ValueError(
            f"{daily} is for {puzzle['reference_date']}, not {reference_date}"
        )
    write(dated, puzzle)


def _sync_day_archive_boards(directory: Path, reference_date: str) -> None:
    root = Path(directory)
    for game in ARCHIVE_BOARD_GAMES:
        daily = root / DAILY_GAME_FILES[game]
        dated = root / archive_board_filename(game, reference_date)
        if not daily.is_file():
            dated.unlink(missing_ok=True)
            continue
        puzzle = json.loads(daily.read_text(encoding="utf-8"))
        if puzzle.get("reference_date") == reference_date:
            sync_dated_archive_board(root, game, reference_date)
        else:
            dated.unlink(missing_ok=True)


def archive_daily_boards(directory: Path) -> list[str]:
    """Write missing dated board copies for every archive game in ``directory``."""
    written: list[str] = []
    root = Path(directory)
    for game, (validate, write) in _archive_board_io().items():
        path = root / DAILY_GAME_FILES[game]
        try:
            puzzle = json.loads(path.read_text(encoding="utf-8"))
            validate(puzzle)
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            continue
        name = archive_board_filename(game, puzzle["reference_date"])
        if (root / name).is_file():
            continue
        write(root / name, puzzle)
        written.append(name)
    return written

def archive_connections_day(directory: Path) -> str | None:
    """Write the dated copy of the directory's Connections board when it is missing.

    Returns the name of the copy written, or None when the directory has no
    valid board or already holds the copy. An unreadable board is left to the
    steps that read the set; a copy that holds another board is left for the
    verifier to refuse.
    """
    before = {path.name for path in Path(directory).glob("connections.*.json")}
    archive_daily_boards(directory)
    after = {path.name for path in Path(directory).glob("connections.*.json")}
    added = after - before
    return next(iter(added), None)

def adopt_served_next_boards(output_dir: Path, reference_date: str) -> list[str]:
    """Preserve past-day archive boards from ``next/`` in ``output_dir``.

    When a cron run misses a day, players still receive boards published ahead
    under ``next/``. The following run skips promoting that day and prunes
    ``next/``; adopting the dated copies first keeps the served boards in the
    archive. Raises ValueError instead of overwriting a conflicting copy.
    """
    next_dir = Path(output_dir) / NEXT_DIRNAME
    adopted: list[str] = []
    for game, (validate, write) in _archive_board_io().items():
        path = next_dir / DAILY_GAME_FILES[game]
        try:
            puzzle = json.loads(path.read_text(encoding="utf-8"))
            validate(puzzle)
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            continue
        served_date = puzzle["reference_date"]
        if served_date >= reference_date:
            continue
        name = archive_board_filename(game, served_date)
        dated_in_next = next_dir / name
        if dated_in_next.is_file():
            next_dated = json.loads(dated_in_next.read_text(encoding="utf-8"))
            validate(next_dated)
            if next_dated != puzzle:
                raise ValueError(
                    f"{dated_in_next} disagrees with {path} for served day {served_date}"
                )
        target = Path(output_dir) / name
        if target.is_file():
            existing = json.loads(target.read_text(encoding="utf-8"))
            validate(existing)
            if existing != puzzle:
                raise ValueError(
                    f"{target} already exists with a different {game} board for {served_date}"
                )
            continue
        write(target, puzzle)
        adopted.append(name)
    return adopted


def _check_connections_partition(
    directory: Path, connection: sqlite3.Connection | None
) -> dict[str, Any]:
    if not (directory / CONNECTIONS_DAILY_FILENAME).is_file():
        return {"checked": False, "reason": "no connections board"}
    if connection is None:
        sys.stderr.write(
            "WARNING: connections partition uniqueness not checked: no database given\n"
        )
        return {"checked": False, "reason": "no database"}
    puzzle = json.loads((directory / CONNECTIONS_DAILY_FILENAME).read_text(encoding="utf-8"))
    try:
        validate_connections_partition_unique(connection, puzzle)
    except AmbiguousPartitionError:
        return {"checked": True, "reason": "ambiguous"}
    return {"checked": True, "reason": None}

def keep_or_promote_day(
    output_dir: Path,
    reference_date: str,
    connection: sqlite3.Connection | None = None,
) -> dict[str, Any] | None:
    """Reuse a set already published for reference_date.

    Players may already have played the day, from output_dir or from the copy
    published ahead under ``next/``, so the day keeps those bytes instead of
    being generated again from a newer database. Returns None when neither
    directory holds that day.

    With ``connection``, a grid the current eligibility policy no longer
    admits is replaced before the day is reported (see
    ``_revalidate_published_grid``); the other artifacts keep their bytes.
    The connections board is also checked against the database for a single
    solution (see ``_check_connections_partition``); the result reports it in
    ``connections_partition``, and an ambiguous board is kept.
    """
    if _published_day(output_dir) == reference_date:
        read_publication(output_dir, reference_date)
        verify_artifacts(output_dir, require_grid=False, require_code_groups=False)
        partition = _check_connections_partition(output_dir, connection)
        revalidated = _revalidate_published_grid(output_dir, reference_date, connection) if connection else None
        if revalidated is not None:
            sync_dated_archive_board(output_dir, "grid", reference_date)
        crossword = _confirm_crossword_day(output_dir, reference_date, connection)
        if crossword is not None and crossword["action"] in ("regenerated", "omitted"):
            sync_dated_archive_board(output_dir, "crossword", reference_date)
        _sync_day_archive_boards(output_dir, reference_date)
        verify_artifacts(output_dir, require_grid=False, require_code_groups=False)
        return _published_result(
            output_dir, reference_date, grid_revalidated=revalidated,
            crossword_confirmed=crossword, connections_partition=partition,
            already_published=True,
        )
    _guard_publication_date(output_dir, reference_date)
    next_dir = output_dir / NEXT_DIRNAME
    if _published_day(next_dir, unreadable_is_empty=True) != reference_date:
        return None
    read_publication(next_dir, reference_date)
    verify_artifacts(next_dir, require_grid=False, require_code_groups=False)
    partition = _check_connections_partition(next_dir, connection)
    _install_files(next_dir, output_dir)
    crossword = _confirm_crossword_day(output_dir, reference_date, connection)
    if crossword is not None and crossword["action"] != "recorded":
        sync_dated_archive_board(output_dir, "crossword", reference_date)
        _copy_crossword_day(output_dir, next_dir, reference_date)
        sync_dated_archive_board(next_dir, "crossword", reference_date)
    revalidated = _revalidate_published_grid(output_dir, reference_date, connection) if connection else None
    if revalidated is not None:
        sync_dated_archive_board(output_dir, "grid", reference_date)
        current = output_dir / GRID_DAILY_FILENAME
        if current.is_file():
            write_intersection_grid_atomic(
                next_dir / GRID_DAILY_FILENAME, json.loads(current.read_text(encoding="utf-8"))
            )
        else:
            (next_dir / GRID_DAILY_FILENAME).unlink(missing_ok=True)
        sync_dated_archive_board(next_dir, "grid", reference_date)
        write_publication(next_dir, read_publication(output_dir, reference_date))
        _copy_daily_set(output_dir, next_dir)
    _sync_day_archive_boards(output_dir, reference_date)
    verify_artifacts(output_dir, require_grid=False, require_code_groups=False)
    return _published_result(
        output_dir, reference_date, grid_revalidated=revalidated,
        crossword_confirmed=crossword, connections_partition=partition,
        promoted_from_next=True,
    )

def _confirm_crossword_day(
    output_dir: Path, reference_date: str, connection: sqlite3.Connection | None
) -> dict[str, Any] | None:
    record = read_crossword_record(output_dir, reference_date)
    if record is None:
        record = confirmed_crossword_record(output_dir, reference_date) or crossword_omission_record(
            reference_date, "published set carries no crossword record"
        )
        write_crossword_record(output_dir, record)
        return {"action": "recorded", "state": record["state"], "source": record["source"]}
    if record["source"] != "daily" or connection is None:
        return None
    previous_day = (date.fromisoformat(reference_date) - timedelta(days=1)).isoformat()
    expected = crossword_context_for(
        reference_date, _served_crossword_record(output_dir, previous_day, adopt=True)
    )
    if expected == record["previous"]:
        return None
    artifact, replacement, public_reason = _generate_crossword(connection, reference_date, expected)
    if artifact is None:
        (output_dir / CROSSWORD_DAILY_FILENAME).unlink(missing_ok=True)
        note_omission(output_dir, "crossword", public_reason)
    else:
        write_json_atomic(output_dir / CROSSWORD_DAILY_FILENAME, artifact, validate_published_crossword)
        note_omission(output_dir, "crossword", None)
    write_crossword_record(output_dir, replacement)
    return {
        "action": "regenerated" if artifact is not None and artifact["status"] == "ready" else "omitted",
        "previous_dataset_version": record["dataset_version"],
        "reason": replacement["reason"],
    }

def _served_crossword_record(
    output_dir: Path, reference_date: str, adopt: bool = False
) -> dict[str, Any] | None:
    record = confirmed_crossword_record(output_dir, reference_date, output_dir / NEXT_DIRNAME)
    if (
        adopt
        and record is not None
        and record["source"] != "pilot"
        and read_crossword_record(output_dir, reference_date) is None
    ):
        write_crossword_record(output_dir, record)
    return record

def _copy_crossword_day(source: Path, target: Path, reference_date: str) -> None:
    artifact = source / CROSSWORD_DAILY_FILENAME
    if artifact.is_file():
        write_json_atomic(
            target / CROSSWORD_DAILY_FILENAME,
            json.loads(artifact.read_text(encoding="utf-8")),
            validate_published_crossword,
        )
    else:
        (target / CROSSWORD_DAILY_FILENAME).unlink(missing_ok=True)
    write_crossword_record(target, read_crossword_record(source, reference_date))
    _copy_daily_set(source, target)

def _copy_daily_set(source: Path, target: Path) -> None:
    value = read_daily_set(source)
    if value is not None:
        write_daily_set(target, value)

def run_daily_puzzles(
    database: Path | str = Path("data/kpop.db"),
    output_dir: Path | str = Path("web/public/data"),
    reference_date: str | date | None = None,
    dry_run: bool = False,
    verify_only: bool = False,
    base_seed: str = "web-launch-v1",
    timer_seconds: int | None = None,
    ahead: bool = False,
    regenerate: bool = False,
    related_clues: bool = False,
    catalog: bool = False,
) -> dict[str, Any]:
    """Orchestrate daily puzzles generation and publication.

    With ``ahead``, the next day's set is also published under ``next/`` so
    the site can switch to it at midnight in Sao Paulo, before the next run.
    A day that is already published is kept unless ``regenerate`` is set.

    A game that fails is left out of its day, which still publishes (see
    ``publish_daily_puzzles``). The run raises ``NoGamePublishedError`` only
    when no game of the reference day could be generated. When that happens
    to the next day, the reference day stays installed and the result says
    so in ``next_skipped``.

    With ``catalog``, the run also publishes the question catalog built from
    the dataset of this run, whether or not the day was kept; it lives in
    ``output_dir`` only, never in ``next/``. Without it a catalog left by an
    earlier run is withdrawn, which is how the flag is turned off again.
    """
    output_dir_path = Path(output_dir)

    if verify_only:
        verify_artifacts(output_dir_path, require_grid=False, require_code_groups=False)
        next_dir = output_dir_path / NEXT_DIRNAME
        if (next_dir / MANIFEST_FILENAME).is_file() or (next_dir / DAILY_SET_FILENAME).is_file():
            verify_artifacts(next_dir, require_grid=False, require_code_groups=False)
        verify_crossword_history(output_dir_path, next_dir)
        return {
            "status": "verified",
            "output_dir": str(output_dir_path),
        }

    db_path = Path(database)
    if not db_path.is_file():
        raise FileNotFoundError(f"Database does not exist: {db_path}")

    iso_date = get_reference_date(reference_date)
    if not dry_run:
        _guard_publication_date(output_dir_path, iso_date)

    try:
        connection = sqlite3.connect(f"{db_path.resolve().as_uri()}?mode=ro", uri=True)
    except sqlite3.Error:
        connection = sqlite3.connect(str(db_path))

    puzzles = next_puzzles = None
    try:
        if not dry_run:
            for directory in (output_dir_path, output_dir_path / NEXT_DIRNAME):
                _recover_installation(directory)
                archive_daily_boards(directory)
            adopt_served_next_boards(output_dir_path, iso_date)
        result = None if dry_run or regenerate else keep_or_promote_day(output_dir_path, iso_date, connection)
        if result is None:
            previous_day = (date.fromisoformat(iso_date) - timedelta(days=1)).isoformat()
            puzzles = generate_daily_puzzles(
                connection,
                reference_date=iso_date,
                base_seed=base_seed,
                timer_seconds=timer_seconds,
                related_clues=related_clues,
                crossword_previous=crossword_context_for(
                    iso_date,
                    _served_crossword_record(output_dir_path, previous_day, adopt=not dry_run),
                ),
            )
            result = publish_daily_puzzles(output_dir_path, puzzles, dry_run=dry_run, connection=connection)
        result["board_swaps"] = declared_board_swaps(result)
        result["evidence_rules"] = evidence_rules_versions(connection)
        if ahead:
            next_puzzles = _publish_next_day(
                output_dir_path, connection, iso_date, result, dry_run,
                base_seed=base_seed, timer_seconds=timer_seconds, related_clues=related_clues,
            )
        datasets = [p for p in (puzzles, next_puzzles) if p is not None and p["dataset"] is not None]
        try:
            result["catalog"] = _publish_run_catalog(
                output_dir_path, connection, catalog, related_clues, dry_run,
                datasets[0] if datasets else None,
            )
        except Exception as exc:  # noqa: BLE001  # catalog publication is optional; record skip on failure
            result["catalog"] = None
            result["catalog_skipped"] = {"error": omission_reason(exc)}
            if not dry_run:
                remove_catalog(output_dir_path)
                verify_artifacts(output_dir_path, require_grid=False, require_code_groups=False)
    finally:
        connection.close()
    return result

def _publish_next_day(
    output_dir: Path,
    connection: sqlite3.Connection,
    iso_date: str,
    result: dict[str, Any],
    dry_run: bool,
    **options: Any,
) -> dict[str, Any] | None:
    next_date = (date.fromisoformat(iso_date) + timedelta(days=1)).isoformat()
    next_dir = output_dir / NEXT_DIRNAME
    try:
        next_puzzles = generate_daily_puzzles(
            connection,
            reference_date=next_date,
            crossword_previous=crossword_context_for(next_date, result["crossword_record"]),
            **options,
        )
        result["next"] = publish_daily_puzzles(
            next_dir,
            next_puzzles,
            dry_run=dry_run,
            previous_grid=output_dir / GRID_DAILY_FILENAME,
            prune=True,
            connection=connection,
        )
        if not dry_run:
            verify_crossword_history(output_dir, next_dir)
    except Exception as exc:  # noqa: BLE001  # next-day pre-publication is optional; clean up on failure
        result.pop("next", None)
        result["next_skipped"] = {"reference_date": next_date, "error": omission_reason(exc)}
        sys.stderr.write(f"Next day {next_date} not published ahead: {omission_reason(exc)}\n")
        if not dry_run:
            _drop_unverifiable_next(output_dir)
        return None
    return next_puzzles

def _drop_unverifiable_next(output_dir: Path) -> None:
    next_dir = output_dir / NEXT_DIRNAME
    if not next_dir.is_dir():
        return
    try:
        if (next_dir / MANIFEST_FILENAME).is_file() or (next_dir / DAILY_SET_FILENAME).is_file():
            verify_artifacts(next_dir, require_grid=False, require_code_groups=False)
        verify_crossword_history(output_dir, next_dir)
    except Exception as exc:  # noqa: BLE001  # cleanup boundary: any verification error invalidates next_dir
        sys.stderr.write(f"Removing {next_dir}, which does not verify: {omission_reason(exc)}\n")
        shutil.rmtree(next_dir)

def _publish_run_catalog(
    output_dir: Path,
    connection: sqlite3.Connection,
    enabled: bool,
    related_clues: bool,
    dry_run: bool,
    puzzles: dict[str, Any] | None,
) -> dict[str, Any] | None:
    if not enabled:
        if not dry_run and remove_catalog(output_dir):
            return {"withdrawn": True}
        return None
    source = None if puzzles is None else puzzles["enriched_dataset" if related_clues else "dataset"]
    if source is None:
        source, _ = generate_dataset(connection, related_clues=related_clues)
    shards = build_catalog(source)
    manifest = (
        build_catalog_manifest(shards) if dry_run else publish_catalog(output_dir, shards)
    )
    if not dry_run:
        verify_artifacts(output_dir, require_grid=False, require_code_groups=False, require_catalog=True)
    return {
        "catalog_version": manifest["catalog_version"],
        "dataset_version": manifest["dataset_version"],
        "lines": catalog_coverage_lines(manifest, shards, "Quiz catalog"),
        "dry_run": dry_run,
    }
