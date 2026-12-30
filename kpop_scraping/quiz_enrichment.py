from __future__ import annotations

from typing import Any

from .quiz_models import Draft, Entity
from .quiz_rendering import DatedFacts, _clues_for_draft, _set_clues


def add_related_clues(
    draft: Draft,
    language: str,
    variants: list[dict[str, Any]],
    dated_facts: DatedFacts,
    entities: dict[str, Entity],
) -> tuple[list[dict[str, Any]], str | None]:
    clues, reason = _clues_for_draft(draft, language, variants[0], dated_facts, entities)
    copies: dict[int, list[Any]] = {}
    derived = []
    for variant in variants:
        question = {
            key: _copy_list(value, copies) if isinstance(value, list) else value
            for key, value in variant.items()
        }
        _set_clues(question, clues)
        derived.append(question)
    return derived, reason


def _copy_list(value: list[Any], copies: dict[int, list[Any]]) -> list[Any]:
    if id(value) not in copies:
        copies[id(value)] = [dict(item) if isinstance(item, dict) else item for item in value]
    return copies[id(value)]
