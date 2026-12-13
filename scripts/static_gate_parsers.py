"""Pure parsers and diffing helpers for scripts/static_gate.py."""

from __future__ import annotations

import json
import re
from collections import Counter
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import unquote

KNIP_KINDS = (
    "binaries",
    "catalog",
    "catalogReferences",
    "dependencies",
    "devDependencies",
    "duplicates",
    "enumMembers",
    "exports",
    "files",
    "namespaceMembers",
    "nsExports",
    "nsTypes",
    "optionalPeerDependencies",
    "subpaths",
    "types",
    "unlisted",
    "unresolved",
)

METRIC_PATTERNS = (
    re.compile(r"\(\s*count\s*=\s*\d+(?:\.\d+)?\s*\)", re.IGNORECASE),
    re.compile(r"\(\s*\d+\s*>\s*\d+\s*\)"),
    re.compile(r"\bcomplexity of \d+\b", re.IGNORECASE),
    re.compile(r"\bmaximum allowed is \d+\b", re.IGNORECASE),
    re.compile(r"\(\s*\d+\s*\)\.\s*maximum allowed is \d+", re.IGNORECASE),
    re.compile(r"\btoo many lines \(\d+\)", re.IGNORECASE),
    re.compile(r"\btoo many parameters \(\d+\)", re.IGNORECASE),
    re.compile(r"\bdeeply nested \(\d+\)", re.IGNORECASE),
    re.compile(r"\btoo many nested callbacks \(\d+\)", re.IGNORECASE),
)


@dataclass(frozen=True)
class Finding:
    rule: str
    path: str
    message: str
    line: int
    subject: str | None = None


def normalize_metric_message(message: str) -> str:
    normalized = message
    for pattern in METRIC_PATTERNS:
        normalized = pattern.sub("METRIC", normalized)
    return normalized


def finding_key(finding: Finding, renames: dict[str, str]) -> tuple[str, str, str]:
    subject = finding.subject if finding.subject is not None else normalize_metric_message(finding.message)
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


def parse_renames(name_status_z: str) -> dict[str, str]:
    tokens = [t for t in name_status_z.split("\0") if t]
    renames: dict[str, str] = {}
    i = 0
    while i < len(tokens):
        status = tokens[i]
        if status.startswith(("R", "C")):
            if i + 2 < len(tokens) and status.startswith("R"):
                renames[tokens[i + 2]] = tokens[i + 1]
            i += 3
        else:
            i += 2
    return renames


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


def _sarif_subject(result: dict) -> str | None:
    rule = result["ruleId"]
    if rule.endswith("-code"):
        total_locs = len(result["locations"]) + len(result.get("relatedLocations") or [])
        structural_hash = (result.get("properties") or {}).get("structural_hash") or ""
        return f"{structural_hash}#{total_locs}"
    if rule == "qlty:file-complexity":
        return ""
    if rule == "qlty:function-complexity":
        return (result.get("partialFingerprints") or {}).get("function.name")
    return None


def parse_sarif(output: str) -> list[Finding]:
    findings = []
    for result in json.loads(output)["runs"][0]["results"]:
        location = result["locations"][0]["physicalLocation"]
        findings.append(
            Finding(
                result["ruleId"],
                unquote(location["artifactLocation"]["uri"]),
                result["message"]["text"],
                location["region"]["startLine"],
                subject=_sarif_subject(result),
            )
        )
    return findings
