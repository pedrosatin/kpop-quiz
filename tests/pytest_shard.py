"""Split the collected tests between the machines of the Python job."""

from __future__ import annotations

from typing import Any

SHARD_ENV = "PYTEST_SHARD"


def shard_items(items: list[Any], shard: str) -> list[Any]:
    """Return the items of ``shard``, written as ``index/total`` from 1.

    Neighbours go to different shards, so the variants of one slow test
    class are spread instead of landing on the same machine.
    """
    index, total = (int(part) for part in shard.split("/"))
    if not 1 <= index <= total:
        raise ValueError(f"invalid {SHARD_ENV}: {shard!r}")
    return items[index - 1::total]
