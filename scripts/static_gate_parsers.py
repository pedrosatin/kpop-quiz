"""Pure parsers and diffing helpers for scripts/static_gate.py."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import unquote

try:
    from scripts.static_gate_symbols import symbol_subject
except ModuleNotFoundError:
    from static_gate_symbols import symbol_subject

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

# Each pattern captures the measured value; the configured limit after it is not a measurement.
METRIC_PATTERNS = (
    re.compile(r"\((?:count|level) = (\d+)\)"),
    re.compile(r"\((\d+) > \d+\)"),
    re.compile(r"\bcomplexity of (\d+)"),
    re.compile(r"\((\d+)\)(?=\. maximum allowed is \d+)", re.IGNORECASE),
)


@dataclass(frozen=True)
class Finding:
    rule: str
    path: str
    message: str
    line: int
    subject: str | None = None
    metric: int | None = None


def metric_value(message: str) -> int:
    for pattern in METRIC_PATTERNS:
        if match := pattern.search(message):
            return int(match.group(1))
    return 0


def finding_metric(finding: Finding) -> int:
    return finding.metric if finding.metric is not None else metric_value(finding.message)


def normalize_metric_message(message: str) -> str:
    for pattern in METRIC_PATTERNS:
        message = pattern.sub("METRIC", message)
    return re.sub(r"(?i)maximum allowed is \d+", "METRIC", message)


def finding_key(finding: Finding, renames: dict[str, str]) -> tuple[str, str, str]:
    subject = finding.subject if finding.subject is not None else normalize_metric_message(finding.message)
    return finding.rule, renames.get(finding.path, finding.path), subject


def find_new(base: list[Finding], head: list[Finding], renames: dict[str, str]) -> list[Finding]:
    """Return head findings with no base counterpart of the same key and an equal or worse metric."""
    allowance: dict[tuple[str, str, str], list[int]] = {}
    for finding in base:
        allowance.setdefault(finding_key(finding, {}), []).append(finding_metric(finding))
    for values in allowance.values():
        values.sort()
    added = set()
    # Largest first, so a big head value takes the big base value before a small one can use it.
    for index in sorted(range(len(head)), key=lambda i: -finding_metric(head[i])):
        values = allowance.get(finding_key(head[index], renames))
        if values and values[-1] >= finding_metric(head[index]):
            values.pop()
        else:
            added.add(index)
    return [finding for index, finding in enumerate(head) if index in added]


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
    findings = []
    for item in json.loads(output):
        path = Path(item["filename"]).resolve()
        line = item["location"]["row"]
        msg = item["message"]
        findings.append(
            Finding(
                item["code"] or "syntax-error",
                path.relative_to(root.resolve()).as_posix(),
                msg,
                line,
                subject=symbol_subject(msg, normalize_metric_message(msg), path, line),
            )
        )
    return findings


def parse_oxlint(output: str, root: Path | None = None) -> list[Finding]:
    findings = []
    for item in json.loads(output)["diagnostics"]:
        line = item["labels"][0]["span"]["line"] if item["labels"] else 1
        msg = item["message"]
        subject = symbol_subject(msg, normalize_metric_message(msg), root / "web" / item["filename"], line) if root is not None else None
        findings.append(Finding(item.get("code", "parse-error"), f"web/{item['filename']}", msg, line, subject=subject))
    return findings


def parse_knip(output: str) -> list[Finding]:
    findings = []
    for issue in json.loads(output)["issues"]:
        for kind in KNIP_KINDS:
            for entry in issue.get(kind, []):
                items = entry if isinstance(entry, list) else [entry]
                name = ", ".join(item["name"] for item in items)
                findings.append(Finding(kind, f"web/{issue['file']}", name, items[0].get("line", 1)))
    return findings


def _sarif_total_locs(result: dict) -> int:
    return len(result["locations"]) + len(result.get("relatedLocations") or [])


def _sarif_subject(result: dict) -> str | None:
    rule = result["ruleId"]
    if rule.endswith("-code"):
        return (result.get("properties") or {}).get("structural_hash") or ""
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
                metric=_sarif_total_locs(result) if result["ruleId"].endswith("-code") else None,
            )
        )
    return findings


def parse_knip_hints(output: str) -> list[Finding]:
    """Read the rows of knip's "Configuration hints" table, which the json reporter leaves out."""
    findings = []
    in_hints = False
    for raw in output.splitlines():
        line = raw.strip()
        if line.startswith("Configuration hints"):
            in_hints = True
        elif in_hints and line:
            findings.append(Finding("config-hint", "web/knip.json", line, 1, subject=line))
    return findings
