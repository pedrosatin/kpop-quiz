"""Schema identity and offline publication reserve for the daily rebuild."""
from __future__ import annotations

import gzip
import hashlib
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

from .storage import MIGRATIONS

def schema_version() -> str:
    """Hash every migration, including edits to an existing migration's DDL."""
    return hashlib.sha256(json.dumps(MIGRATIONS, ensure_ascii=True).encode()).hexdigest()

def marker_path(database: Path) -> Path:
    return database.with_name(database.name + ".schema")

REFRESHED_AT_PREFIX = "refreshed_at="

def compatible(database: Path) -> bool:
    """True when the marker's first line is the current schema hash."""
    marker = marker_path(database)
    if not (database.is_file() and marker.is_file()):
        return False
    lines = marker.read_text().splitlines()
    return bool(lines) and lines[0].strip() == schema_version()

def write_marker(database: Path, refreshed_at: datetime) -> None:
    """Mark a completed refresh: the schema hash, then when it finished (UTC)."""
    moment = refreshed_at.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    marker_path(database).write_text(f"{schema_version()}\n{REFRESHED_AT_PREFIX}{moment}\n")

def refreshed_at(database: Path) -> datetime | None:
    """When the last completed refresh of a compatible database finished, if the marker says."""
    if not compatible(database):
        return None
    for line in marker_path(database).read_text().splitlines()[1:]:
        if line.startswith(REFRESHED_AT_PREFIX):
            try:
                moment = datetime.strptime(line[len(REFRESHED_AT_PREFIX):].strip(), "%Y-%m-%dT%H:%M:%S%z")
            except ValueError:
                return None
            return moment.astimezone(timezone.utc)
    return None

def install_reserve(target: Path) -> None:
    """Install the publication-only database shipped with the source, without network."""
    reserve = Path(__file__).resolve().parents[1] / "data" / "publication-reserve.sqlite.gz"
    target.write_bytes(gzip.decompress(reserve.read_bytes()))

PUBLIC_COLUMNS = {
    "entities": "id,wikidata_id,entity_type,canonical_name",
    "entity_aliases": "entity_id,language,name,alias_type",
    "facts": "id,statement_id,subject_entity_id,predicate,property_id,rank,value_wikidata_id,value_entity_id,value_time,value_precision,valid_from,valid_from_precision,valid_to,valid_to_precision,qualifiers_json,references_json,status,status_reason,quality_flags_json,extractor_version",
    "fact_evidence": "fact_id,evidence_type,source_key,locator,reference_hash,snippet,wikidata_snapshot_id,source_revision_id",
    "wikidata_entity_snapshots": "id,wikidata_id,external_revision_id",
    "source_revisions": "id,source_page_id,external_revision_id",
    "source_pages": "id,provider,language,external_page_id,wikidata_id,title",
    "catalog_entries": "source_page_id,type_check_id,state,analyzed_wikidata_id",
    "wikidata_type_checks": "id,wikidata_id,external_revision_id,instance_of_json",
}

def export_reserve(source: Path, target: Path) -> None:
    """Export a reviewed collection as a compact, publication-only SQLite reserve."""
    with sqlite3.connect(f"{source.resolve().as_uri()}?mode=ro", uri=True) as original, sqlite3.connect(":memory:") as output:
        for table, columns in PUBLIC_COLUMNS.items():
            rows = original.execute(f"SELECT {columns} FROM {table} ORDER BY rowid")  # noqa: S608  # table/columns from PUBLIC_COLUMNS
            names = columns.split(",")
            output.execute(f"CREATE TABLE {table} ({columns})")
            output.executemany(f"INSERT INTO {table} VALUES ({','.join('?' for _ in names)})", rows)  # noqa: S608  # table from PUBLIC_COLUMNS; values bound
        output.commit()
        target.write_bytes(gzip.compress(output.serialize(), mtime=0))

if __name__ == "__main__":
    print(schema_version())
