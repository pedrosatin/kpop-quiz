"""Display names for published puzzle labels (ADR 028 addendum B6.1).

Strips zero-width characters from every published name and, when a reviewed
short form exists for a group QID, emits that same spelling in pt-BR and en.
Existing artifacts keep their puzzle_id; the web layer mirrors these rules at
render time.
"""

from __future__ import annotations

from collections.abc import Mapping

from .quiz_models import Entity

ZERO_WIDTH_CHARS = ("\u200b", "\u200c", "\u200d", "\ufeff")
_ZERO_WIDTH_TRANSLATION = str.maketrans({char: None for char in ZERO_WIDTH_CHARS})

GROUP_SHORT_DISPLAY: Mapping[str, Mapping[str, object]] = {
    "Q10728972": {
        "display": "AKMU",
        "evidence": (
            {
                "source_key": "wikipedia:en",
                "locator": (
                    "wikipedia:en:pageid=39049726:revid=1383771025"
                    '#lead: formerly "Akdong Musician"; name AKMU'
                ),
                "source_url": (
                    "https://en.wikipedia.org/w/index.php?curid=39049726&oldid=1383771025"
                ),
            },
            {
                "source_key": "wikidata",
                "locator": (
                    "wikidata:Q10728972:revid=2563935179"
                    '#labels.en = "AKMU"; labels.pt = "Akdong Musician"'
                ),
                "source_url": (
                    "https://www.wikidata.org/w/index.php?title=Q10728972&oldid=2563935179"
                ),
            },
        ),
    },
    "Q282104": {
        "display": "BIGBANG",
        "evidence": (
            {
                "source_key": "wikipedia:en",
                "locator": (
                    "wikipedia:en:pageid=6207376:revid=1387957677"
                    '#lead: "stylized in all caps"'
                ),
                "source_url": (
                    "https://en.wikipedia.org/w/index.php?curid=6207376&oldid=1387957677"
                ),
            },
            {
                "source_key": "wikidata",
                "locator": (
                    "wikidata:Q282104:revid=2563801744"
                    '#labels.en = "BigBang"; labels.pt = "Big Bang"'
                ),
                "source_url": (
                    "https://www.wikidata.org/w/index.php?title=Q282104&oldid=2563801744"
                ),
            },
        ),
    },
    "Q51885404": {
        "display": "(G)I-DLE",
        "evidence": (
            {
                "source_key": "wikidata",
                "locator": (
                    "wikidata:Q51885404:revid=2550140308"
                    '#aliases.en/pt include "(G)I-DLE"'
                ),
                "source_url": (
                    "https://www.wikidata.org/w/index.php?title=Q51885404&oldid=2550140308"
                ),
            },
            {
                "source_key": "wikipedia:en",
                "locator": (
                    "wikipedia:en:pageid=57057212:revid=1383781504"
                    '#lead: formerly known as "(G)I-dle"'
                ),
                "source_url": (
                    "https://en.wikipedia.org/w/index.php?curid=57057212&oldid=1383781504"
                ),
            },
        ),
    },
}


def strip_zero_width(value: str) -> str:
    """Remove U+200B, U+200C, U+200D and U+FEFF from a display string."""
    return value.translate(_ZERO_WIDTH_TRANSLATION)


def has_zero_width(value: str) -> bool:
    return any(char in value for char in ZERO_WIDTH_CHARS)


def locale_source_name(entity: Entity, locale: str) -> str:
    """Raw locale label from the entity, before short-form overrides."""
    if locale == "pt-BR":
        raw = entity.names.get("pt") or entity.names.get("pt-BR") or entity.canonical_name
    else:
        raw = entity.names.get("en") or entity.canonical_name
    return strip_zero_width(raw)


def canonical_group_display(entity: Entity) -> str:
    """Single canonical display name for contexts without per-locale disambiguators."""
    short = GROUP_SHORT_DISPLAY.get(entity.wikidata_id)
    if short is not None:
        return strip_zero_width(str(short["display"]))
    return strip_zero_width(entity.canonical_name)


def group_display_labels(entity: Entity) -> dict[str, str]:
    """Bilingual labels for a published group item (ADR 028 B6.1).

    A reviewed short form wins in both locales. Otherwise each locale keeps its
    source label after zero-width cleanup.
    """
    short = GROUP_SHORT_DISPLAY.get(entity.wikidata_id)
    if short is not None:
        display = strip_zero_width(str(short["display"]))
        return {"pt-BR": display, "en": display}
    return {
        "pt-BR": locale_source_name(entity, "pt-BR"),
        "en": locale_source_name(entity, "en"),
    }
