"""Daily-puzzle relevance floor helpers (ADR 056)."""

from __future__ import annotations

import logging
from collections.abc import Mapping, Sequence
from typing import TypeVar

from .group_relevance_scoring import (
    DAILY_TARGET_MIN_SCORE,
    HIGH_RELEVANCE_MIN_SCORE,
    RELEVANCE_FALLBACK_LOG,
    load_latest_relevance_scores,
    meets_relevance_floor,
    scores_above_floor,
)
from .quiz_models import Fact

logger = logging.getLogger(__name__)

T = TypeVar("T")


def load_daily_relevance_scores(connection) -> dict[str, int]:
    """Newest complete ADR 014 snapshot, or empty when the floor stays inactive."""
    return load_latest_relevance_scores(connection)


def log_relevance_fallback(game: str, detail: str) -> None:
    """Record that a daily generator returned to pre-floor selection."""
    logger.info(RELEVANCE_FALLBACK_LOG, f"{game}: {detail}")


def group_scores_for_people(
    facts: Sequence[Fact], group_scores: Mapping[str, int]
) -> dict[str, int]:
    """Map each person QID to the best relevance score among documented groups."""
    best: dict[str, int] = {}
    for fact in facts:
        if fact.predicate == "has_member" and fact.value_entity is not None:
            group_id = fact.subject.wikidata_id
            person_id = fact.value_entity.wikidata_id
        elif fact.predicate == "member_of" and fact.value_entity is not None:
            person_id = fact.subject.wikidata_id
            group_id = fact.value_entity.wikidata_id
        else:
            continue
        score = group_scores.get(group_id)
        if score is None:
            continue
        previous = best.get(person_id)
        if previous is None or score > previous:
            best[person_id] = score
    return best


def entity_relevance_score(
    wikidata_id: str,
    entity_type: str,
    group_scores: Mapping[str, int],
    person_scores: Mapping[str, int],
) -> int | None:
    if entity_type == "group":
        return group_scores.get(wikidata_id)
    if entity_type == "person":
        return person_scores.get(wikidata_id)
    return group_scores.get(wikidata_id)


def prefer_floor(
    preferred: Sequence[T],
    fallback: Sequence[T],
    *,
    game: str,
    detail: str,
) -> tuple[list[T], bool]:
    """Return preferred items when non-empty; otherwise fallback and log."""
    if preferred:
        return list(preferred), False
    if fallback:
        log_relevance_fallback(game, detail)
        return list(fallback), True
    return [], False


def high_relevance_ids(scores: Mapping[str, int]) -> frozenset[str]:
    return scores_above_floor(scores, HIGH_RELEVANCE_MIN_SCORE)


def daily_target_ids(scores: Mapping[str, int]) -> frozenset[str]:
    return scores_above_floor(scores, DAILY_TARGET_MIN_SCORE)
