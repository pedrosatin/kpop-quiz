#!/usr/bin/env python3
"""Fail when HEAD has static analysis findings that the merge base does not."""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIGS = ("ruff.toml", ".qlty/qlty.toml", "web/.oxlintrc.json", "web/knip.json")
WEB_LINKS = ("web/node_modules", "web/.astro")
KNIP_KINDS = (
    "binaries",
    "catalog",
    "dependencies",
    "devDependencies",
    "duplicates",
    "enumMembers",
    "exports",
    "files",
    "namespaceMembers",
    "optionalPeerDependencies",
    "types",
    "unlisted",
    "unresolved",
)


@dataclass(frozen=True)
class Finding:
    rule: str
    path: str
    message: str
    line: int


def finding_key(finding: Finding, renames: dict[str, str]) -> tuple[str, str, str]:
    subject = ""
    if not finding.rule.endswith("-code"):
        subject = re.sub(r"\d+", "N", re.sub(r"\s*\([^)]*\)", "", finding.message))
    return finding.rule, renames.get(finding.path, finding.path), subject


def find_new(base: list[Finding], head: list[Finding], renames: dict[str, str]) -> list[Finding]:
    allowance = Counter(finding_key(finding, {}) for finding in base)
    added = []
    for finding in head:
        key = finding_key(finding, renames)
        if allowance[key] > 0:
            allowance[key] -= 1
        else:
            added.append(finding)
    return added


def parse_renames(name_status: str) -> dict[str, str]:
    rows = (line.split("\t") for line in name_status.splitlines() if line.startswith("R"))
    return {new: old for _, old, new in rows}


def parse_ruff(output: str, root: Path) -> list[Finding]:
    return [
        Finding(
            item["code"] or "syntax-error",
            Path(item["filename"]).resolve().relative_to(root.resolve()).as_posix(),
            item["message"],
            item["location"]["row"],
        )
        for item in json.loads(output)
    ]


def parse_oxlint(output: str) -> list[Finding]:
    return [
        Finding(
            item.get("code", "parse-error"),
            f"web/{item['filename']}",
            item["message"],
            item["labels"][0]["span"]["line"] if item["labels"] else 1,
        )
        for item in json.loads(output)["diagnostics"]
    ]


def parse_knip(output: str) -> list[Finding]:
    findings = []
    for issue in json.loads(output)["issues"]:
        for kind in KNIP_KINDS:
            for entry in issue.get(kind, []):
                items = entry if isinstance(entry, list) else [entry]
                name = ", ".join(item["name"] for item in items)
                findings.append(Finding(kind, f"web/{issue['file']}", name, items[0].get("line", 1)))
    return findings


def parse_sarif(output: str) -> list[Finding]:
    findings = []
    for result in json.loads(output)["runs"][0]["results"]:
        location = result["locations"][0]["physicalLocation"]
        findings.append(
            Finding(
                result["ruleId"],
                location["artifactLocation"]["uri"],
                result["message"]["text"],
                location["region"]["startLine"],
            )
        )
    return findings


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
    return parse_oxlint(run([str(web / "node_modules/.bin/oxlint"), "-f", "json"], web, (0, 1)))


def scan_knip(root: Path) -> list[Finding]:
    web = root / "web"
    command = [str(web / "node_modules/.bin/knip"), "--no-progress", "--reporter", "json", "--no-exit-code"]
    return parse_knip(run(command, web))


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
    try:
        run(["git", "worktree", "add", "--detach", "--force", str(directory), ref], root)
        prepare_base(directory, root)
        return {tool: SCANNERS[tool](directory) for tool in tools}
    finally:
        subprocess.run(["git", "worktree", "remove", "--force", str(directory)], cwd=root, check=False)
        shutil.rmtree(directory, ignore_errors=True)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base", default="origin/master", help="ref to compare against")
    parser.add_argument("--tool", action="append", choices=sorted(SCANNERS), help="repeatable; default: all")
    args = parser.parse_args(argv)
    tools = args.tool or list(SCANNERS)

    base = run(["git", "merge-base", args.base, "HEAD"], ROOT).strip()
    renames = parse_renames(run(["git", "diff", "--name-status", "-M", base], ROOT))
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
