"""Read quiz inputs and derive their deterministic dataset version."""

from __future__ import annotations

import json
import sqlite3
from collections import Counter, defaultdict
from datetime import date
from collections.abc import Iterable

from .entities import PSEUDONYM_ALIAS_TYPE
from .group_relevance_scoring import load_latest_relevance_scores
from .person_evidence import is_coarse_birth_place
from .quiz_models import Entity, Evidence, Fact, GENERATOR_VERSION
from .quiz_schema import DATASET_SCHEMA_VERSION
from .quiz_templates import TEMPLATE_VERSION, TEMPLATES
from .quiz_utils import hash_payload
from .revision_time import stored_revision_timestamp
from .sources import SOURCE_POLICY_VERSION

def _load_group_relevance(connection: sqlite3.Connection) -> dict[str, int]:
    return load_latest_relevance_scores(connection)

def _load_entities(connection: sqlite3.Connection) -> dict[int, Entity]:
    rows = connection.execute(
        "SELECT id, wikidata_id, entity_type, canonical_name FROM entities ORDER BY wikidata_id"
    ).fetchall()
    names: dict[int, dict[str, str]] = defaultdict(dict)
    aliases: dict[int, list[str]] = defaultdict(list)
    for row in connection.execute(
        """
        SELECT entity_id, language, name, alias_type FROM entity_aliases
        WHERE alias_type != ?
        ORDER BY entity_id, language, alias_type, name
        """,
        (PSEUDONYM_ALIAS_TYPE,),
    ):
        entity_id = int(row["entity_id"])
        aliases[entity_id].append(row["name"])
        if row["alias_type"] == "label" and row["language"] in {"pt", "en"}:
            names[entity_id].setdefault(row["language"], row["name"])
    release_types = {}
    if connection.execute(
        "SELECT 1 FROM sqlite_master WHERE name='wikidata_type_checks'"
    ).fetchone():
        for check in connection.execute(
            "SELECT wikidata_id, external_revision_id, instance_of_json "
            "FROM wikidata_type_checks ORDER BY external_revision_id DESC"
        ):
            classes = set(json.loads(check["instance_of_json"]))
            kinds = {
                kind for qid, kind in (("Q482994", "album"), ("Q134556", "single"))
                if qid in classes
            }
            kind = next(iter(kinds)) if len(kinds) == 1 else None
            release_types.setdefault(check["wikidata_id"], (kind, check["external_revision_id"]))
    return {
        int(row["id"]): Entity(
            row["wikidata_id"],
            row["entity_type"],
            row["canonical_name"],
            names.get(int(row["id"]), {}),
            tuple(aliases.get(int(row["id"]), ())),
            *release_types.get(row["wikidata_id"], (
                "album" if row["entity_type"] == "album" else None, None
            )),
        )
        for row in rows
    }

def _load_facts(
    connection: sqlite3.Connection,
    entities: dict[int, Entity],
) -> tuple[list[Fact], Counter[str]]:
    evidence = _load_evidence(connection)
    rejected: Counter[str] = Counter()
    supported = {
        "formed_on", "born_on", "has_member", "member_of", "record_label",
        "performed_by", "released_on",
    }
    rows = connection.execute(
        """
        SELECT id, statement_id, subject_entity_id, predicate, value_entity_id,
               value_time, value_precision, valid_from, valid_from_precision,
               valid_to, valid_to_precision, quality_flags_json, status, status_reason
        FROM facts ORDER BY statement_id
        """
    ).fetchall()
    conflicts = _open_conflict_index(row for row in rows if row["status"] == "conflict")
    accepted: list[Fact] = []
    for row in rows:
        if row["status"] != "accepted":
            reason = row["status_reason"] or "no_reason"
            rejected[f"fact_{row['status']}__{reason}"] += 1
            continue
        if is_coarse_birth_place(row["predicate"], json.loads(row["quality_flags_json"])):
            rejected["coarse_birth_place_excluded"] += 1
            continue
        if row["predicate"] not in supported:
            rejected["unsupported_predicate"] += 1
            continue
        if _has_open_conflict(row, conflicts):
            rejected["open_conflict"] += 1
            continue
        fact_evidence = evidence.get(int(row["id"]), ())
        if not fact_evidence:
            rejected["missing_evidence"] += 1
            continue
        subject = entities.get(int(row["subject_entity_id"]))
        value_id = row["value_entity_id"]
        value_entity = entities.get(int(value_id)) if value_id is not None else None
        if subject is None or (value_id is not None and value_entity is None):
            rejected["missing_entity"] += 1
            continue
        accepted.append(
            Fact(
                row["statement_id"],
                subject,
                row["predicate"],
                value_entity,
                row["value_time"],
                row["value_precision"],
                row["valid_from"],
                row["valid_from_precision"],
                row["valid_to"],
                row["valid_to_precision"],
                tuple(json.loads(row["quality_flags_json"])),
                fact_evidence,
            )
        )
    return accepted, rejected

def _groups_with_complete_members(
    connection: sqlite3.Connection,
    facts: list[Fact],
) -> set[str]:
    statements: dict[str, int] = defaultdict(int)
    for wikidata_id, in connection.execute(
        """
        SELECT e.wikidata_id
        FROM facts f JOIN entities e ON e.id = f.subject_entity_id
        WHERE f.predicate = 'has_member' AND f.status NOT IN ('superseded', 'stale')
        """
    ):
        statements[wikidata_id] += 1
    loaded: dict[str, int] = defaultdict(int)
    for fact in facts:
        if fact.predicate == "has_member":
            loaded[fact.subject.wikidata_id] += 1
    return {qid for qid, count in loaded.items() if statements.get(qid) == count}

def _table_has_column(connection: sqlite3.Connection, table: str, column: str) -> bool:
    return any(row[1] == column for row in connection.execute(f"PRAGMA table_info({table})"))


def _load_evidence(connection: sqlite3.Connection) -> dict[int, tuple[Evidence, ...]]:
    result: dict[int, list[Evidence]] = defaultdict(list)
    ws_ts = (
        "ws.revision_timestamp"
        if _table_has_column(connection, "wikidata_entity_snapshots", "revision_timestamp")
        else "NULL"
    )
    sr_ts = (
        "sr.revision_timestamp"
        if _table_has_column(connection, "source_revisions", "revision_timestamp")
        else "NULL"
    )
    rows = connection.execute(
        f"""
        SELECT fe.fact_id, f.statement_id, fe.source_key, fe.locator, fe.evidence_type,
               ws.wikidata_id, ws.external_revision_id AS wikidata_revision,
               {ws_ts} AS wikidata_revision_timestamp,
               sp.language, sp.external_page_id,
               sr.external_revision_id AS wikipedia_revision,
               {sr_ts} AS wikipedia_revision_timestamp
        FROM fact_evidence fe
        JOIN facts f ON f.id=fe.fact_id
        LEFT JOIN wikidata_entity_snapshots ws ON ws.id=fe.wikidata_snapshot_id
        LEFT JOIN source_revisions sr ON sr.id=fe.source_revision_id
        LEFT JOIN source_pages sp ON sp.id=sr.source_page_id
        ORDER BY fe.fact_id, fe.evidence_type, fe.locator, fe.source_key
        """  # noqa: S608  # column expressions are literal constants, no external input
    )
    for row in rows:
        if row["evidence_type"] == "wikipedia_revision":
            revision = int(row["wikipedia_revision"])
            url = (
                f"https://{row['language']}.wikipedia.org/w/index.php?"
                f"curid={row['external_page_id']}&oldid={revision}"
            )
            timestamp = stored_revision_timestamp(row["wikipedia_revision_timestamp"])
        else:
            revision = int(row["wikidata_revision"])
            url = (
                "https://www.wikidata.org/w/index.php?title="
                f"Special:EntityPage/{row['wikidata_id']}&oldid={revision}"
            )
            timestamp = stored_revision_timestamp(row["wikidata_revision_timestamp"])
        result[int(row["fact_id"])].append(
            Evidence(
                row["statement_id"],
                row["source_key"],
                row["locator"],
                url,
                revision,
                timestamp,
            )
        )
    return {key: tuple(values) for key, values in result.items()}

VALUE_SCOPED_CONFLICT_PREDICATES = frozenset(
    {"has_member", "member_of", "record_label", "performed_by"}
)

ConflictIndex = dict[tuple[int, str], set[int | None]]

def _open_conflict_index(conflicts: Iterable[sqlite3.Row]) -> ConflictIndex:
    index: ConflictIndex = defaultdict(set)
    for conflict in conflicts:
        index[conflict["subject_entity_id"], conflict["predicate"]].add(
            conflict["value_entity_id"]
        )
    return dict(index)

def _has_open_conflict(row: sqlite3.Row, conflicts: ConflictIndex) -> bool:
    values = conflicts.get((row["subject_entity_id"], row["predicate"]))
    if values is None:
        return False
    if row["predicate"] in VALUE_SCOPED_CONFLICT_PREDICATES:
        return row["value_entity_id"] in values
    return True

def _entity_version_row(entity: Entity) -> dict[str, object]:
    row: dict[str, object] = {
        "canonical_name": entity.canonical_name,
        "entity_type": entity.entity_type,
        "names": entity.names,
        "aliases": entity.aliases,
        "release_kind": entity.release_kind,
        "release_revision": entity.release_revision,
        "wikidata_id": entity.wikidata_id,
    }
    if entity.display_name:
        row["display_name"] = entity.display_name
        row["display_evidence"] = [item.payload() for item in entity.display_evidence]
    return row

def _dataset_version(
    connection: sqlite3.Connection,
    entities: dict[int, Entity],
    reference_date: date,
) -> str:
    fact_rows = [
        dict(row)
        for row in connection.execute(
            """
            SELECT f.statement_id, subject.wikidata_id AS subject_wikidata_id,
                   f.predicate, f.property_id, f.rank,
                   COALESCE(value.wikidata_id, f.value_wikidata_id) AS value_wikidata_id,
                   value_time, value_precision, valid_from, valid_from_precision,
                   valid_to, valid_to_precision, qualifiers_json, references_json,
                   status, status_reason, quality_flags_json, extractor_version
            FROM facts f
            JOIN entities subject ON subject.id=f.subject_entity_id
            LEFT JOIN entities value ON value.id=f.value_entity_id
            ORDER BY f.statement_id
            """
        )
    ]
    evidence_rows = [
        dict(row)
        for row in connection.execute(
            """
            SELECT f.statement_id, fe.evidence_type, fe.source_key, fe.locator,
                   fe.reference_hash, fe.snippet,
                   ws.wikidata_id, ws.external_revision_id AS wikidata_revision,
                   sp.provider, sp.language, sp.external_page_id,
                   sr.external_revision_id AS source_revision
            FROM fact_evidence fe JOIN facts f ON f.id=fe.fact_id
            LEFT JOIN wikidata_entity_snapshots ws ON ws.id=fe.wikidata_snapshot_id
            LEFT JOIN source_revisions sr ON sr.id=fe.source_revision_id
            LEFT JOIN source_pages sp ON sp.id=sr.source_page_id
            ORDER BY f.statement_id, fe.evidence_type, fe.locator, fe.source_key
            """
        )
    ]
    entity_rows = [
        _entity_version_row(entity)
        for entity in sorted(entities.values(), key=lambda item: item.wikidata_id)
    ]
    version_payload = {
        "entities": entity_rows,
        "evidence": evidence_rows,
        "facts": fact_rows,
        "generator_version": GENERATOR_VERSION,
        "reference_date": reference_date.isoformat(),
        "schema_version": DATASET_SCHEMA_VERSION,
        "source_policy_version": SOURCE_POLICY_VERSION,
        "template_version": TEMPLATE_VERSION,
        "templates": TEMPLATES,
    }
    return hash_payload(version_payload)
