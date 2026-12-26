"""Match group identities inside titles without comparing every pair."""

from __future__ import annotations

import unicodedata
from collections.abc import Iterable
from functools import lru_cache


@lru_cache(maxsize=65536)
def match_tokens(label: str) -> tuple[str, ...]:
    normalized = unicodedata.normalize("NFKD", label).casefold()
    characters = (
        character if character.isalnum() else " "
        for character in normalized
        if not unicodedata.combining(character)
    )
    return tuple("".join(characters).split())


def identity_index(identities: Iterable[tuple[str, bool]]) -> frozenset[str]:
    """Compact forms of the identities ``_contains_identity`` may match."""
    compact = set()
    for identity, allow_short in identities:
        tokens = match_tokens(identity)
        if not tokens or (not allow_short and len(tokens) == 1 and len(tokens[0]) < 3):
            continue
        compact.add("".join(tokens))
    return frozenset(compact)


def label_mentions_index(label: str, index: frozenset[str], longest: int) -> bool:
    tokens = match_tokens(label)
    for start in range(len(tokens)):
        candidate = ""
        for token in tokens[start:]:
            candidate += token
            if candidate in index:
                return True
            if len(candidate) >= longest:
                break
    return False
