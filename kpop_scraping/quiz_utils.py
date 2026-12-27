"""Deterministic hashing helpers shared by quiz modules."""

from __future__ import annotations

import hashlib
import os
import sqlite3
import unicodedata
from collections import defaultdict
from dataclasses import dataclass
from datetime import UTC, date, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from .storage import canonical_json

if TYPE_CHECKING:
    from .quiz_models import Fact


def require_present[T](
    value: T | None,
    message: str,
    error_type: type[Exception] = RuntimeError,
) -> T:
    """Return value when not None, else raise error_type(message)."""
    if value is None:
        raise error_type(message)
    return value


def resolve_cli_date_and_seed(
    args_date: date | None, args_seed: str | None, game_slug: str
) -> tuple[date, str]:
    """Resolve reference date and deterministic seed for a puzzle CLI."""
    if args_date is not None:
        reference_date = args_date
        default_seed = f"kpop-{game_slug}-daily-{args_date.isoformat()}"
    else:
        reference_date = datetime.now(UTC).date()
        default_seed = f"kpop-{game_slug}-{reference_date.isoformat()}"
    return reference_date, (args_seed if args_seed is not None else default_seed)


def open_readonly_sqlite(database: Path, connect: Any = None) -> sqlite3.Connection:
    """Open a SQLite database read-only, falling back to plain path when URI fails."""
    opener = connect or sqlite3.connect
    try:
        connection = opener(f"{database.resolve().as_uri()}?mode=ro", uri=True)
    except sqlite3.Error:
        connection = opener(str(database))
    connection.row_factory = sqlite3.Row
    return connection


@dataclass(frozen=True)
class PuzzleCliSpec:
    parser: Any
    game_slug: str
    game_label: str
    failure_label: str
    id_key: str
    generate: Any
    write_atomic: Any
    connect: Any = None


def paths_refer_to_same_file(first: Path, second: Path) -> bool:
    """Return True if two paths refer to the same file, including via symlinks or hard links."""
    try:
        if first.exists() and second.exists():
            return os.path.samefile(first, second)
    except OSError:
        pass
    return first.resolve() == second.resolve()


def validate_database_and_output(database: Path, output: Path | None) -> str | None:
    """Return an error message if database is missing or output points to it."""
    if not database.is_file():
        return f"Database does not exist: {database}"
    if output is not None and paths_refer_to_same_file(database, output):
        return f"Output path must not overwrite the input database: {output}"
    return None


def run_puzzle_cli(spec: PuzzleCliSpec, argv: list[str] | None) -> int:
    """Shared CLI execution flow for deterministic single-puzzle generators."""
    import json
    import sys

    args = spec.parser.parse_args(argv)
    path_error = validate_database_and_output(args.database, args.output)
    if path_error is not None:
        sys.stderr.write(f"{path_error}\n")
        return 1

    reference_date, seed = resolve_cli_date_and_seed(args.date, args.seed, spec.game_slug)
    connection = open_readonly_sqlite(args.database, connect=spec.connect)
    try:
        puzzle = spec.generate(connection, seed=seed, reference_date=reference_date)
    except (sqlite3.Error, ValueError) as exc:
        sys.stderr.write(f"{spec.failure_label} generation failed: {type(exc).__name__}: {exc}\n")
        return 1
    finally:
        connection.close()

    if args.output is not None:
        try:
            spec.write_atomic(args.output, puzzle)
        except (OSError, ValueError) as exc:
            sys.stderr.write(f"Failed to write {spec.game_label.lower()} output: {exc}\n")
            return 1
        print(f"{spec.game_label} written to {args.output} ({spec.id_key}: {puzzle[spec.id_key][:12]}...)")
    else:
        sys.stdout.write(json.dumps(puzzle, indent=2, ensure_ascii=False) + "\n")
    return 0


def hash_payload(payload: Any) -> str:
    return hashlib.sha256(canonical_json(payload)).hexdigest()


def digest(*parts: str) -> str:
    return hashlib.sha256("\x1f".join(parts).encode("utf-8")).hexdigest()


REFERENCE_TIMEZONE = "America/Sao_Paulo"


class ReferenceTimezoneError(RuntimeError):
    """The reference time zone is missing from the environment."""


def reference_zone() -> ZoneInfo:
    """Return America/Sao_Paulo, the time zone of every daily reference date.

    A missing time zone raises instead of falling back to UTC, which would
    publish the next day between 21:00 and midnight in Sao Paulo.
    """
    try:
        return ZoneInfo(REFERENCE_TIMEZONE)
    except ZoneInfoNotFoundError as exc:
        raise ReferenceTimezoneError(
            f"time zone {REFERENCE_TIMEZONE} is unavailable; install the tzdata package "
            "or the system time zone database, or pass an explicit date"
        ) from exc


def reference_date_today() -> str:
    """Return today as ISO YYYY-MM-DD in America/Sao_Paulo (see ``reference_zone``)."""
    return datetime.now(reference_zone()).date().isoformat()


def display_key(label: str) -> str:
    """Normalize a displayed label so look-alike titles share one key."""
    normalized = unicodedata.normalize("NFKC", label).casefold()
    return "".join(
        character for character in normalized
        if not character.isspace() and not unicodedata.category(character).startswith("P")
    )


def ambiguous_release_ids(facts: list[Fact]) -> set[str]:
    """Ids of album/release subjects whose displayed title, in any language, is shared."""
    releases = {
        fact.subject.wikidata_id: fact.subject
        for fact in facts
        if fact.subject.entity_type in {"release", "album"}
    }
    ambiguous: set[str] = set()
    for language in ("pt-BR", "en"):
        ids_by_label: dict[str, set[str]] = defaultdict(set)
        for qid, release in releases.items():
            ids_by_label[display_key(release.name(language))].add(qid)
        ambiguous.update(
            qid for ids in ids_by_label.values() if len(ids) > 1 for qid in ids
        )
    return ambiguous
