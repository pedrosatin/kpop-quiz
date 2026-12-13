"""Closed revision rosters for evidence-backed idol/group matching."""

from __future__ import annotations

from collections import Counter, defaultdict
from dataclasses import dataclass
import gzip
import hashlib
import itertools
import json
from pathlib import Path
import re
import sqlite3

from .infobox import infobox_fields
from .quiz_repository import _load_entities, _load_facts
from .quiz_utils import hash_payload

VERSION = "pairs-coverage-v1"
SEMANTICS = "listed_in_current_members_of_each_cited_revision"
LINK = re.compile(r"\[\[([^\[\]|#:\n]+)(?:\|[^\[\]\n]+)?\]\]")
QID_PATTERN = re.compile(r"Q[1-9][0-9]*")
MAX_SEARCH_COMBINATIONS = 20000
ROSTER_QUERY = """
    SELECT sp.wikidata_id, sp.language, sp.external_page_id,
           sr.external_revision_id, sw.snapshot_path, sw.content_sha256
    FROM source_pages sp JOIN source_revisions sr ON sr.source_page_id=sp.id
         AND sr.external_revision_id=sp.revision_id
    JOIN source_revision_wikitext sw ON sw.source_revision_id=sr.id
    ORDER BY sp.wikidata_id, sp.language, sr.external_revision_id
"""


@dataclass(frozen=True)
class _RosterIndex:
    names: dict[str, set[str]]
    relations: dict[tuple[str, str], list]


def strict_roster(text: str) -> tuple[list[str], tuple[int, int]]:
    """Accept only an entirely accounted-for list; unsupported text fails closed."""
    fields = infobox_fields(text)
    if len(re.findall(r"\|\s*current_members\s*=", text, re.I)) != 1:
        raise ValueError("missing_or_duplicate_current_members")
    if "current_members" not in fields:
        raise ValueError("missing_current_members")
    span = fields["current_members"]
    raw = text[slice(*span)].strip()
    wrapper = re.fullmatch(r"\{\{\s*(plainlist|ubl|hlist|unbulleted list)\s*\|(.*)\}\}", raw, re.I | re.S)
    if wrapper:
        raw = wrapper.group(2)
    links = list(LINK.finditer(raw))
    rest = LINK.sub("", raw)
    rest = re.sub(r"<br\s*/?>", "", rest, flags=re.I)
    if not links or re.sub(r"[\s*|]", "", rest):
        raise ValueError("unparsed_roster_content")
    names = [m.group(1).replace("_", " ").strip() for m in links]
    if len(set(names)) != len(names):
        raise ValueError("duplicate_roster_names")
    return names, span


def _index_person_names(entities: dict) -> dict[str, set[str]]:
    names: dict[str, set[str]] = defaultdict(set)
    for entity in entities.values():
        if entity.entity_type == "person":
            for name in entity.identity_names():
                names[name.replace("_", " ").strip().casefold()].add(entity.wikidata_id)
    return names


def _index_member_relations(facts: list) -> dict[tuple[str, str], list]:
    relations: dict[tuple[str, str], list] = defaultdict(list)
    for fact in facts:
        if (
            fact.predicate == "has_member"
            and fact.value_entity
            and fact.subject.entity_type == "group"
            and fact.value_entity.entity_type == "person"
        ):
            relations[(fact.subject.wikidata_id, fact.value_entity.wikidata_id)].append(fact)
    return relations


def _wikipedia_revision_url(row: sqlite3.Row) -> str:
    return (
        f"https://{row['language']}.wikipedia.org/w/index.php"
        f"?curid={row['external_page_id']}&oldid={row['external_revision_id']}"
    )


def _load_verified_snapshot(raw_root: Path, row: sqlite3.Row) -> dict:
    path = (raw_root / row["snapshot_path"]).resolve()
    if not path.is_relative_to(raw_root.resolve()):
        raise ValueError("snapshot_outside_raw_root")
    open_snapshot = gzip.open if path.suffix == ".gz" else open
    with open_snapshot(path, "rb") as snapshot_file:
        content = snapshot_file.read()
    if hashlib.sha256(content).hexdigest() != row["content_sha256"]:
        raise ValueError("snapshot_hash_mismatch")
    snapshot = json.loads(content)
    if snapshot.get("revid") != row["external_revision_id"] or snapshot.get("pageid") != row["external_page_id"]:
        raise ValueError("snapshot_identity_mismatch")
    return snapshot


def _resolve_person_qid(name: str, group: str, names: dict[str, set[str]]) -> str:
    ids = names.get(name.casefold(), set())
    if len(ids) != 1:
        raise ValueError("unresolved_roster_identity")
    person = next(iter(ids))
    if not QID_PATTERN.fullmatch(person) or not QID_PATTERN.fullmatch(group):
        raise ValueError("invalid_qid")
    return person


def _collect_member_evidence(
    group_facts: list, row: sqlite3.Row, span: tuple[int, int], source_url: str
) -> list[dict]:
    rev_id = row["external_revision_id"]
    page_id = row["external_page_id"]
    language = row["language"]
    evidence = [
        ev.payload()
        for fact in group_facts
        for ev in fact.evidence
        if ev.revision_id == rev_id
        and ev.source_url == source_url
        and _inside_field(ev.locator, span, language, page_id, rev_id)
    ]
    if not evidence:
        raise ValueError("missing_roster_relation_evidence")
    return sorted(evidence, key=lambda ev: (ev["fact_base_id"], ev["locator"]))


def _resolve_roster_members(
    row: sqlite3.Row, listed: list[str], span: tuple[int, int], index: _RosterIndex
) -> dict[str, list[dict]]:
    group = row["wikidata_id"]
    source_url = _wikipedia_revision_url(row)
    members: dict[str, list[dict]] = {}
    for name in listed:
        person = _resolve_person_qid(name, group, index.names)
        if person in members:
            raise ValueError("duplicate_roster_identity")
        members[person] = _collect_member_evidence(index.relations.get((group, person), []), row, span, source_url)
    return members


def _build_roster_entry(row: sqlite3.Row, raw_root: Path, index: _RosterIndex) -> dict:
    snapshot = _load_verified_snapshot(raw_root, row)
    listed, span = strict_roster(snapshot["wikitext"])
    members = _resolve_roster_members(row, listed, span, index)
    return {
        "members": members,
        "evidence": {
            "source_url": _wikipedia_revision_url(row),
            "revision_id": row["external_revision_id"],
            "locator": f"infobox.current_members:{span[0]}:{span[1]}",
            "snapshot_sha256": row["content_sha256"],
        },
    }


def _collect_closed_rosters(
    connection: sqlite3.Connection, raw_root: Path, by_qid: dict, index: _RosterIndex
) -> tuple[dict, Counter]:
    excluded: Counter = Counter()
    rosters: dict = {}
    for row in connection.execute(ROSTER_QUERY):
        group = row["wikidata_id"]
        if group not in by_qid or by_qid[group].entity_type != "group":
            continue
        try:
            entry = _build_roster_entry(row, raw_root, index)
            rosters.setdefault(group, entry)
        except (OSError, ValueError, KeyError, TypeError) as exc:
            excluded[str(exc) if isinstance(exc, ValueError) else type(exc).__name__] += 1
    return rosters, excluded


def _pick_private_representatives(rosters: dict, groups: tuple[str, ...]) -> list[str] | None:
    people: list[str] = []
    for group in groups:
        choices = set(rosters[group]["members"])
        for other in groups:
            if other != group:
                choices -= set(rosters[other]["members"])
        if not choices:
            return None
        people.append(sorted(choices)[0])
    return people


def _build_sample(rosters: dict, by_qid: dict, groups: tuple[str, ...], people: list[str]) -> dict:
    return {
        "semantics": SEMANTICS,
        "period": "each_source_revision_only",
        "pairs": [
            {
                "person_id": person,
                "person_name": by_qid[person].canonical_name,
                "group_id": group,
                "group_name": by_qid[group].canonical_name,
                "evidence": rosters[group]["members"][person],
            }
            for group, person in zip(groups, people, strict=True)
        ],
        "matrix": [
            {
                "person_id": person,
                "group_id": group,
                "state": "true" if person in rosters[group]["members"] else "false",
                "evidence": rosters[group]["evidence"],
            }
            for person in people
            for group in groups
        ],
        "matching_count": 1,
    }


def _select_private_sample(rosters: dict, by_qid: dict, size: int) -> tuple[dict | None, int]:
    searched = 0
    for groups in itertools.combinations(sorted(rosters), size):
        searched += 1
        if searched > MAX_SEARCH_COMBINATIONS:
            break
        people = _pick_private_representatives(rosters, groups)
        if people is not None:
            return _build_sample(rosters, by_qid, groups, people), searched
    return None, searched


def measure(connection: sqlite3.Connection, raw_root: Path, size: int = 4) -> dict:
    """Read accepted facts and hash-verified snapshots without mutating either."""
    if size not in (4, 5, 6):
        raise ValueError("size must be 4, 5 or 6")
    connection.row_factory = sqlite3.Row
    entities = _load_entities(connection)
    facts, rejected = _load_facts(connection, entities)
    by_qid = {entity.wikidata_id: entity for entity in entities.values()}
    index = _RosterIndex(names=_index_person_names(entities), relations=_index_member_relations(facts))
    rosters, excluded = _collect_closed_rosters(connection, raw_root, by_qid, index)
    sample, searched = _select_private_sample(rosters, by_qid, size)
    report = {
        "schema_version": VERSION,
        "requested_pairs": size,
        "status": "ready" if sample else "insufficient_coverage",
        "semantics": SEMANTICS,
        "accepted_relation_pairs": len(index.relations),
        "closed_rosters": len(rosters),
        "rejected_facts": dict(sorted(rejected.items())),
        "rejected_rosters": dict(sorted(excluded.items())),
        "searched_group_sets": min(searched, MAX_SEARCH_COMBINATIONS),
        "search_complete": searched <= MAX_SEARCH_COMBINATIONS,
        "selection_policy": "private_representatives_only",
        "limitations": [
            "Missing relations remain unknown outside fully resolved current_members fields.",
            "Revision rosters do not establish present-day or lifetime membership.",
            "Insufficiency describes this conservative selection policy, not every possible unique matching.",
        ],
        "sample": sample,
    }
    report["report_id"] = hash_payload(report)
    return report


def _inside_field(locator: str, span: tuple[int, int], language: str, page_id: int, revision_id: int) -> bool:
    prefix = f"wikipedia:{language}:pageid={page_id}:revid={revision_id}"
    match = re.fullmatch(re.escape(prefix) + r"#wikitext\[(\d+):(\d+)\]", locator)
    return bool(match and span[0] <= int(match[1]) < int(match[2]) <= span[1])
