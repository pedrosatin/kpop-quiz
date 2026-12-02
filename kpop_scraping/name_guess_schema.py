"""Schema checks and validation for name guess puzzle artifacts.

The shared checks from ``puzzle_schema`` are bound to ``_require`` with
``partial`` at import time, so patching ``_require`` does not reach them.
"""

from __future__ import annotations

import re
import unicodedata
from collections import Counter
from datetime import date
from functools import partial
from pathlib import Path
from typing import Any

from .puzzle_schema import (
    require_bilingual_text,
    require_hash,
    require_qid,
    validate_evidence,
)
from .quiz_schema import write_json_atomic
from .quiz_utils import hash_payload

NAME_GUESS_SCHEMA_VERSION = "kpop-name-guess-puzzle-v1"

NAME_GUESS_ROOT_FIELDS = frozenset(
    {
        "schema_version",
        "puzzle_id",
        "dataset_version",
        "reference_date",
        "word_length",
        "max_attempts",
        "target",
        "valid_guesses",
    }
)

TARGET_REQUIRED_FIELDS = frozenset(
    {
        "id",
        "canonical_name",
        "normalized_name",
        "labels",
        "entity_type",
        "evidence",
    }
)

TARGET_ALL_FIELDS = TARGET_REQUIRED_FIELDS | frozenset({"clues"})

CLUES_ALLOWED_FIELDS = frozenset(
    {"debut_year", "agency", "members_count", "description", "hints"}
)

_DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")
_NORMALIZED_NAME_PATTERN = re.compile(r"^[A-Z]+$")

def _require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(f"Invalid name guess puzzle schema: {message}")

_require_hash = partial(require_hash, _require)
_require_qid = partial(require_qid, _require)
_require_bilingual_text = partial(require_bilingual_text, _require)
_validate_evidence = partial(validate_evidence, _require)

def _require_date(value: Any, field_name: str) -> None:
    _require(
        isinstance(value, str) and bool(_DATE_PATTERN.match(value)),
        f"{field_name} must be a valid ISO date YYYY-MM-DD",
    )
    try:
        date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(
            f"Invalid name guess puzzle schema: {field_name} is not a calendar date"
        ) from exc

def normalize_name(name: str) -> str:
    """Normalize a display name to uppercase ASCII alphabetic characters.

    Strips accents via NFKD decomposition, removes punctuation, symbols, and spaces,
    and returns uppercase letters [A-Z].
    """
    decomposed = unicodedata.normalize("NFKD", name)
    return "".join(c.upper() for c in decomposed if "A" <= c.upper() <= "Z")

def compute_guess_feedback(target: str, guess: str) -> list[str]:
    """Compute positional feedback ('correct', 'present', 'absent') for a guess.

    Implements a strict two-pass algorithm to handle duplicate letters accurately.
    Both target and guess must be uppercase strings of the same non-empty length.
    """
    if not isinstance(target, str) or not isinstance(guess, str):
        raise ValueError("Target and guess must be string instances")
    if len(target) != len(guess):
        raise ValueError(
            f"Target length ({len(target)}) and guess length ({len(guess)}) must match"
        )
    if not target or not target.isalpha() or not target.isupper():
        raise ValueError("Target must be a non-empty uppercase alphabetic string")
    if not guess or not guess.isalpha() or not guess.isupper():
        raise ValueError("Guess must be a non-empty uppercase alphabetic string")

    n = len(target)
    result: list[str | None] = [None] * n
    letter_counts: Counter[str] = Counter(target)

    for i in range(n):
        if guess[i] == target[i]:
            result[i] = "correct"
            letter_counts[guess[i]] -= 1

    for i in range(n):
        if result[i] is None:
            g_char = guess[i]
            if letter_counts[g_char] > 0:
                result[i] = "present"
                letter_counts[g_char] -= 1
            else:
                result[i] = "absent"

    return [str(status) for status in result]

def generate_share_summary(
    reference_date: str,
    attempts: list[list[str]],
    won: bool,
    max_attempts: int = 6,
    high_contrast: bool = False,
) -> str:
    """Generate text share summary with block emojis."""
    score_text = f"{len(attempts)}/{max_attempts}" if won else f"X/{max_attempts}"
    lines = [f"K-pop Guess {reference_date} {score_text}", ""]

    emoji_map = {
        "correct": "🟦" if high_contrast else "🟩",
        "present": "🟧" if high_contrast else "🟨",
        "absent": "⬛",
    }

    for attempt in attempts:
        row = "".join(emoji_map.get(status, "⬛") for status in attempt)
        lines.append(row)

    return "\n".join(lines)

def _validate_hints(hints: Any) -> None:
    _require(isinstance(hints, list) and 1 <= len(hints) <= 2,
             "target.clues.hints must contain one or two hints")
    for index, hint in enumerate(hints):
        path = f"target.clues.hints[{index}]"
        _require(isinstance(hint, dict) and hint.keys() == {"text", "evidence"},
                 f"{path} must contain text and evidence")
        _require_bilingual_text(hint["text"], f"{path}.text")
        _validate_evidence_list(hint["evidence"], f"{path}.evidence")

def _validate_clues(clues: Any) -> None:
    _require(isinstance(clues, dict), "target.clues must be an object")
    _require(
        set(clues.keys()).issubset(CLUES_ALLOWED_FIELDS),
        f"target.clues contains unexpected fields: {sorted(set(clues.keys()) - CLUES_ALLOWED_FIELDS)}",
    )
    if "debut_year" in clues:
        debut_year = clues["debut_year"]
        _require(
            type(debut_year) is int and 1900 <= debut_year <= 2100,
            "target.clues.debut_year must be an integer between 1900 and 2100",
        )
    if "agency" in clues:
        agency = clues["agency"]
        if isinstance(agency, dict):
            _require_bilingual_text(agency, "target.clues.agency")
        else:
            _require(
                isinstance(agency, str) and len(agency) > 0,
                "target.clues.agency must be a non-empty string or bilingual object",
            )
    if "members_count" in clues:
        members_count = clues["members_count"]
        _require(
            type(members_count) is int and 1 <= members_count <= 50,
            "target.clues.members_count must be an integer between 1 and 50",
        )
    if "description" in clues:
        _require_bilingual_text(clues["description"], "target.clues.description")

    if "hints" in clues:
        _validate_hints(clues["hints"])

def _validate_evidence_list(ev_list: Any, path: str) -> None:
    _require(isinstance(ev_list, list), f"{path} must be a list")
    _require(len(ev_list) >= 1, f"{path} must contain at least one evidence item")
    for ev_idx, ev in enumerate(ev_list):
        _validate_evidence(ev, f"{path}[{ev_idx}]")

def _validate_target(target: Any, word_length: int) -> str:
    _require(isinstance(target, dict), "target must be an object")
    _require(
        TARGET_REQUIRED_FIELDS.issubset(set(target.keys()))
        and set(target.keys()).issubset(TARGET_ALL_FIELDS),
        f"target has missing or unexpected fields: {sorted(set(target.keys()) ^ TARGET_ALL_FIELDS)}",
    )
    _require_qid(target["id"], "target.id")
    _require(
        isinstance(target["canonical_name"], str) and len(target["canonical_name"]) > 0,
        "target.canonical_name must be a non-empty string",
    )
    normalized_name = target["normalized_name"]
    _require(
        isinstance(normalized_name, str)
        and bool(_NORMALIZED_NAME_PATTERN.match(normalized_name)),
        "target.normalized_name must be an uppercase string matching ^[A-Z]+$",
    )
    _require(
        len(normalized_name) == word_length,
        f"target.normalized_name length ({len(normalized_name)}) does not match word_length ({word_length})",
    )
    _require_bilingual_text(target["labels"], "target.labels")
    _require(
        target["entity_type"] in {"group", "person"},
        "target.entity_type must be either 'group' or 'person'",
    )

    if "clues" in target:
        _validate_clues(target["clues"])

    _validate_evidence_list(target["evidence"], "target.evidence")

    return normalized_name

def _validate_valid_guesses(
    valid_guesses: Any, word_length: int, normalized_name: str
) -> None:
    _require(isinstance(valid_guesses, list), "valid_guesses must be a list")
    _require(len(valid_guesses) >= 1, "valid_guesses must contain at least one guess")

    for idx, guess in enumerate(valid_guesses):
        _require(
            isinstance(guess, str)
            and len(guess) == word_length
            and bool(_NORMALIZED_NAME_PATTERN.match(guess)),
            f"valid_guesses[{idx}] ('{guess}') must be an uppercase string matching ^[A-Z]{{{word_length}}}$",
        )

    _require(
        len(valid_guesses) == len(set(valid_guesses)),
        "valid_guesses contains duplicate words",
    )

    _require(
        normalized_name in valid_guesses,
        f"target.normalized_name ('{normalized_name}') must be in valid_guesses",
    )

def validate_name_guess_puzzle(payload: dict[str, Any]) -> None:
    """Validate that payload conforms to kpop-name-guess-puzzle-v1 specification.

    Raises ValueError when the payload is invalid.
    """
    _require(isinstance(payload, dict), "root payload must be an object")
    _require(
        set(payload.keys()) == NAME_GUESS_ROOT_FIELDS,
        f"root payload has missing or extra fields: {sorted(set(payload.keys()) ^ NAME_GUESS_ROOT_FIELDS)}",
    )
    _require(
        payload["schema_version"] == NAME_GUESS_SCHEMA_VERSION,
        f"schema_version must be {NAME_GUESS_SCHEMA_VERSION}",
    )
    _require_hash(payload["puzzle_id"], "puzzle_id")
    _require_hash(payload["dataset_version"], "dataset_version")
    _require_date(payload["reference_date"], "reference_date")

    word_length = payload["word_length"]
    _require(
        type(word_length) is int and 3 <= word_length <= 10,
        "word_length must be an integer between 3 and 10",
    )

    max_attempts = payload["max_attempts"]
    _require(
        type(max_attempts) is int and 4 <= max_attempts <= 8,
        "max_attempts must be an integer between 4 and 8",
    )

    normalized_name = _validate_target(payload["target"], word_length)
    _validate_valid_guesses(payload["valid_guesses"], word_length, normalized_name)
    _require(
        payload["puzzle_id"] == name_guess_puzzle_id(payload),
        "puzzle_id does not match the SHA-256 of the canonical payload without puzzle_id",
    )

def name_guess_puzzle_id(payload: dict[str, Any]) -> str:
    """Identity of a puzzle: SHA-256 of its canonical JSON without ``puzzle_id``.

    Saves in the browser are keyed by this id, so every published field,
    labels included, must be covered by it.
    """
    return hash_payload({k: v for k, v in payload.items() if k != "puzzle_id"})

def write_name_guess_puzzle_atomic(target_path: Path, payload: dict[str, Any]) -> bytes:
    """Validate and atomically write a name guess puzzle JSON file."""
    return write_json_atomic(target_path, payload, validate_name_guess_puzzle)
