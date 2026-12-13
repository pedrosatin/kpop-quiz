#!/usr/bin/env python3
"""Fail when HEAD has new static analysis findings, or worse metrics, than the merge base."""

from __future__ import annotations

import argparse
import os
import shutil
import signal
import subprocess
import sys
import tempfile
from pathlib import Path

try:
    from scripts.static_gate_parsers import (
        Finding,
        find_new,
        finding_key,
        metric_value,
        normalize_metric_message,
        parse_knip,
        parse_knip_hints,
        parse_oxlint,
        parse_renames,
        parse_ruff,
        parse_sarif,
    )
except ModuleNotFoundError:
    from static_gate_parsers import (
        Finding,
        find_new,
        finding_key,
        metric_value,
        normalize_metric_message,
        parse_knip,
        parse_knip_hints,
        parse_oxlint,
        parse_renames,
        parse_ruff,
        parse_sarif,
    )

__all__ = [
    "Finding",
    "find_new",
    "finding_key",
    "metric_value",
    "normalize_metric_message",
    "parse_knip",
    "parse_knip_hints",
    "parse_oxlint",
    "parse_renames",
    "parse_ruff",
    "parse_sarif",
]

ROOT = Path(__file__).resolve().parent.parent
CONFIGS = ("ruff.toml", ".qlty/qlty.toml", "web/.oxlintrc.json", "web/knip.json")
WEB_LINKS = ("web/node_modules", "web/.astro")


def run(command: list[str], cwd: Path, ok_codes: tuple[int, ...] = (0,)) -> str:
    result = subprocess.run(command, cwd=cwd, capture_output=True, text=True, check=False)
    if result.returncode not in ok_codes:
        raise RuntimeError(f"{' '.join(command)} exited {result.returncode}:\n{result.stderr or result.stdout}")
    return result.stdout


def ruff_command() -> list[str]:
    if shutil.which("ruff"):
        return ["ruff"]
    return ["uvx", "--constraints", str(ROOT / "requirements-lint.txt"), "ruff"]


def qlty_binary() -> str:
    return os.environ.get("QLTY_BIN") or shutil.which("qlty") or str(Path.home() / ".qlty/bin/qlty")


def scan_ruff(root: Path) -> list[Finding]:
    command = [*ruff_command(), "check", ".", "--output-format=json", "--exit-zero", "--no-cache"]
    return parse_ruff(run(command, root), root)


def scan_oxlint(root: Path) -> list[Finding]:
    web = root / "web"
    return parse_oxlint(run([str(web / "node_modules/.bin/oxlint"), "-f", "json"], web, (0, 1)), root)


def scan_knip(root: Path) -> list[Finding]:
    web = root / "web"
    knip = str(web / "node_modules/.bin/knip")
    # The json reporter omits configuration hints, so a huge --max-issues leaves exit code 1 to mean hints only.
    command = [knip, "--no-progress", "--max-issues", "1000000"]
    result = subprocess.run([*command, "--reporter", "json"], cwd=web, capture_output=True, text=True, check=False)
    if result.returncode not in (0, 1):
        raise RuntimeError(f"{' '.join(command)} exited {result.returncode}:\n{result.stderr or result.stdout}")
    findings = parse_knip(result.stdout)
    if result.returncode == 1:
        detail = subprocess.run(command, cwd=web, capture_output=True, text=True, check=False)
        findings += parse_knip_hints(detail.stdout + detail.stderr)
    return findings


def scan_qlty(root: Path) -> list[Finding]:
    return parse_sarif(run([qlty_binary(), "smells", "--all", "--sarif", "--quiet"], root))


SCANNERS = {"ruff": scan_ruff, "oxlint": scan_oxlint, "knip": scan_knip, "qlty": scan_qlty}


def prepare_base(directory: Path, root: Path) -> None:
    for config in CONFIGS:
        source = root / config
        if source.is_file():
            target = directory / config
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, target)
    for link in WEB_LINKS:
        source = root / link
        target = directory / link
        if source.is_dir() and target.parent.is_dir() and not target.exists():
            target.symlink_to(source, target_is_directory=True)


def scan_base(ref: str, tools: list[str], root: Path) -> dict[str, list[Finding]]:
    directory = Path(tempfile.mkdtemp(prefix="static-gate-"))
    worktree_added = False

    def cleanup() -> None:
        nonlocal worktree_added
        if worktree_added:
            res = subprocess.run(
                ["git", "worktree", "remove", "--force", str(directory)],
                cwd=root,
                capture_output=True,
                text=True,
                check=False,
            )
            worktree_added = False
            if res.returncode != 0:
                print(f"warning: failed to remove worktree {directory}: {res.stderr.strip()}", file=sys.stderr)
        shutil.rmtree(directory, ignore_errors=True)

    previous_sigterm = signal.getsignal(signal.SIGTERM)

    def handle_sigterm(_signum: int, _frame: object) -> None:
        cleanup()
        sys.exit(143)

    signal.signal(signal.SIGTERM, handle_sigterm)
    try:
        run(["git", "worktree", "add", "--detach", "--force", str(directory), ref], root)
        worktree_added = True
        prepare_base(directory, root)
        return {tool: SCANNERS[tool](directory) for tool in tools}
    finally:
        signal.signal(signal.SIGTERM, previous_sigterm)
        cleanup()


def resolve_merge_base(ref: str, root: Path) -> str | None:
    try:
        return run(["git", "merge-base", ref, "HEAD"], root).strip()
    except RuntimeError as exc:
        print(
            f"Could not compute merge-base with '{ref}'. "
            "Ensure the ref exists and the clone has enough history (e.g. git fetch origin or fetch-depth: 0).\n"
            f"{exc}",
            file=sys.stderr,
        )
        return None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="origin/master", help="ref to compare against")
    parser.add_argument("--tool", action="append", choices=sorted(SCANNERS), help="repeatable; default: all")
    args = parser.parse_args(argv)
    tools = args.tool or list(SCANNERS)

    base = resolve_merge_base(args.base, ROOT)
    if base is None:
        return 2
    renames = parse_renames(run(["git", "diff", "--name-status", "-M", "-z", base], ROOT))
    before = scan_base(base, tools, ROOT)

    total = 0
    for tool in tools:
        added = find_new(before[tool], SCANNERS[tool](ROOT), renames)
        total += len(added)
        print(f"{tool}: {len(added)} new finding(s) against {args.base}")
        for finding in added:
            print(f"- {finding.path}:{finding.line} [{finding.rule}] {finding.message}")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main())
