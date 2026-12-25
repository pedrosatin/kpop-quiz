"""Per-round cache for parsed group infobox fields and field items."""

from __future__ import annotations

import contextlib
import contextvars
from collections.abc import Callable, Iterator, Sequence

from .infobox import InfoboxItem, field_items, infobox_fields

_ROUND_INFOBOX_CACHE: contextvars.ContextVar[dict[str, dict] | None] = (
    contextvars.ContextVar("round_infobox_cache", default=None)
)


@contextlib.contextmanager
def infobox_cache_scope() -> Iterator[None]:
    """Reuse parsed musical-artist infoboxes within a single validation round."""
    token = _ROUND_INFOBOX_CACHE.set({"fields": {}, "items": {}})
    try:
        yield
    finally:
        _ROUND_INFOBOX_CACHE.reset(token)


def cached_infobox_fields(
    cache_key: tuple[int, int],
    wikitext: str,
    reader: Callable[[str], dict[str, tuple[int, int]]] | None = None,
) -> dict[str, tuple[int, int]]:
    """Read musical-artist infobox fields once per page when a scope is active."""
    read = reader or infobox_fields
    cache = _ROUND_INFOBOX_CACHE.get()
    if cache is None:
        return read(wikitext)
    spans = cache["fields"].get(cache_key)
    if spans is None:
        spans = read(wikitext)
        cache["fields"][cache_key] = spans
    return spans


def cached_field_items(
    cache_key: tuple[int, int, str],
    wikitext: str,
    span: tuple[int, int],
    reader: Callable[[str, tuple[int, int]], list[InfoboxItem]] | None = None,
) -> Sequence[InfoboxItem]:
    """Read one infobox field's items once per page when a scope is active."""
    read = reader or field_items
    cache = _ROUND_INFOBOX_CACHE.get()
    if cache is None:
        return read(wikitext, span)
    items = cache["items"].get(cache_key)
    if items is None:
        items = tuple(read(wikitext, span))
        cache["items"][cache_key] = items
    return items
