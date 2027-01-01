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
) -> str | None:
    clues, reason = _clues_for_draft(draft, language, variants[0], dated_facts, entities)
    for variant in variants:
        _set_clues(variant, clues)
    return reason


def copy_variant_groups(groups: list[list[dict[str, Any]]]) -> list[list[dict[str, Any]]]:
    return _copy_containers(groups, {})


def _copy_containers(value: Any, copies: dict[int, Any]) -> Any:
    if id(value) in copies:
        return copies[id(value)]
    if isinstance(value, dict):
        copy: Any = {
            key: _copy_containers(item, copies) if isinstance(item, (dict, list)) else item
            for key, item in value.items()
        }
    else:
        copy = [
            _copy_containers(item, copies) if isinstance(item, (dict, list)) else item
            for item in value
        ]
    copies[id(value)] = copy
    return copy
