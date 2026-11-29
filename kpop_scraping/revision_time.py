"""Revision timestamps extracted from stored Wikimedia snapshots.

Wikipedia page snapshots expose ``revisions[0].timestamp`` when the collect
request asked for ``rvprop=ids|timestamp``. Wikidata entity snapshots expose
``modified``. Both are written by the same response that already carries the
revision id, so reading them never needs a new Wikimedia request.
"""

from __future__ import annotations

import re
from typing import Any

_TIMESTAMP = re.compile(
    r"^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}:\d{2})(?:\.\d+)?Z$"
)

MISSING_REVISION_TIMESTAMP = ""


def normalize_revision_timestamp(value: str) -> str | None:
    """Return ``YYYY-MM-DDTHH:MM:SSZ`` or ``None`` when ``value`` is not one."""
    match = _TIMESTAMP.fullmatch(value.strip())
    if match is None:
        return None
    return f"{match.group(1)}T{match.group(2)}Z"


def revision_timestamp_from_payload(payload: Any) -> str | None:
    """Return the revision timestamp embedded in a stored snapshot, if any."""
    if not isinstance(payload, dict):
        return None
    modified = payload.get("modified")
    if isinstance(modified, str):
        normalized = normalize_revision_timestamp(modified)
        if normalized is not None:
            return normalized
    revisions = payload.get("revisions")
    if isinstance(revisions, list) and revisions:
        first = revisions[0]
        if isinstance(first, dict):
            timestamp = first.get("timestamp")
            if isinstance(timestamp, str):
                return normalize_revision_timestamp(timestamp)
    return None


def stored_revision_timestamp(value: str | None) -> str | None:
    """Map a DB column value to the optional artifact field.

    ``None`` and the empty probed marker both mean the artifact omits the
    field. A normalized timestamp is returned as-is.
    """
    if value is None or value == MISSING_REVISION_TIMESTAMP:
        return None
    return normalize_revision_timestamp(value)
