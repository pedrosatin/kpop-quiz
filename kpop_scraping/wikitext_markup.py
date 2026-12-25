"""Linear-time markup scanners for Wikipedia wikitext and Commons HTML."""

from __future__ import annotations

import re
from collections.abc import Callable

_INERT_OPEN = re.compile(r"<!--|<nowiki\b", re.I)
_NOWIKI_CLOSE = re.compile(r"</nowiki\s*>", re.I)
_REF_OPEN = re.compile(r"<ref", re.I)
_REF_CLOSE = re.compile(r"</ref>", re.I)
_REF_CLOSE_WS = re.compile(r"</ref\s*>", re.I)
_TAG_OPEN = re.compile(r"</?[a-z]", re.I)
_COMMENT_OPEN = re.compile(r"<!--")
_MARKUP_OPEN = re.compile(r"<!--|<ref|</?[a-z]", re.I)
_LT_OPEN = re.compile(r"<")


class _ForwardCursor:
    def __init__(self, text: str) -> None:
        self.text = text
        self.pos: dict[str, int | None] = {">": -1, "/": -1}
        self.closed_missing: set[str] = set()

    def find_char(self, char: str, after: int) -> int:
        cached = self.pos[char]
        if cached is None:
            return -1
        if cached < after:
            found = self.text.find(char, after)
            self.pos[char] = None if found < 0 else found
            return found
        return cached

    def is_self_closing(self, after: int, gt: int) -> bool:
        if gt <= after or self.text[gt - 1] != "/":
            return False
        slash = self.find_char("/", after)
        return slash < 0 or slash >= gt - 1

    def comment_end(self, start: int) -> int | None:
        if "-->" in self.closed_missing:
            return None
        close = self.text.find("-->", start + 4)
        if close < 0:
            self.closed_missing.add("-->")
            return None
        return close + 3

    def block_end(self, key: str, pattern: re.Pattern[str], after: int) -> int | None:
        if key in self.closed_missing:
            return None
        found = pattern.search(self.text, after)
        if found is None:
            self.closed_missing.add(key)
            return None
        return found.end()

    def nowiki_end(self, after: int) -> int | None:
        gt = self.find_char(">", after)
        return None if gt < 0 else self.block_end("nowiki", _NOWIKI_CLOSE, gt + 1)

    def ref_end(
        self,
        after: int,
        close_pattern: re.Pattern[str],
        fallback_to_tag: bool,
    ) -> int | None:
        gt = self.find_char(">", after)
        if gt < 0:
            return None
        if self.is_self_closing(after, gt):
            return gt + 1
        end = self.block_end("ref", close_pattern, gt + 1)
        if end is not None:
            return end
        return gt + 1 if fallback_to_tag else None


def _scan(
    text: str,
    pattern: re.Pattern[str],
    end_of: Callable[[int, int], int | None],
    replacement: str | None = "",
) -> str:
    parts: list[str] = []
    out_pos = 0
    scan_pos = 0
    while (match := pattern.search(text, scan_pos)) is not None:
        start, after = match.start(), match.end()
        end = end_of(start, after)
        if end is None:
            scan_pos = after
            continue
        parts.append(text[out_pos:start])
        parts.append(" " * (end - start) if replacement is None else replacement)
        out_pos = scan_pos = end
    if out_pos == 0:
        return text
    parts.append(text[out_pos:])
    return "".join(parts)


def mask_inert_text(text: str) -> str:
    """Replace closed comments and ``<nowiki>`` blocks with spaces."""
    cursor = _ForwardCursor(text)

    def end_of(start: int, after: int) -> int | None:
        return (
            cursor.comment_end(start)
            if text.startswith("<!--", start)
            else cursor.nowiki_end(after)
        )

    return _scan(text, _INERT_OPEN, end_of, replacement=None)


def mask_person_markup(text: str) -> str:
    """Replace closed comments, refs, and tags with spaces."""
    cursor = _ForwardCursor(text)

    def end_of(start: int, after: int) -> int | None:
        if text.startswith("<!--", start):
            return cursor.comment_end(start)
        if after - start == 4 and text[start:after].lower() == "<ref":
            return cursor.ref_end(after, _REF_CLOSE_WS, fallback_to_tag=True)
        gt = cursor.find_char(">", after)
        return gt + 1 if gt >= 0 else None

    return _scan(text, _MARKUP_OPEN, end_of, replacement=None)


def strip_refs(text: str) -> str:
    """Remove self-closing and closed ``<ref>`` blocks in linear time."""
    cursor = _ForwardCursor(text)
    return _scan(
        text,
        _REF_OPEN,
        lambda _s, after: cursor.ref_end(after, _REF_CLOSE, fallback_to_tag=False),
    )


def strip_comments(text: str) -> str:
    """Remove closed HTML comments in linear time."""
    cursor = _ForwardCursor(text)
    return _scan(text, _COMMENT_OPEN, lambda start, _a: cursor.comment_end(start))


def strip_tags(text: str) -> str:
    """Remove closed HTML-like tags starting with an ASCII letter."""
    cursor = _ForwardCursor(text)

    def end_of(_s: int, after: int) -> int | None:
        gt = cursor.find_char(">", after)
        return gt + 1 if gt >= 0 else None

    return _scan(text, _TAG_OPEN, end_of)


def strip_trailing_note(text: str) -> str:
    """Remove one trailing parenthetical note and surrounding spaces."""
    stripped = text.rstrip()
    if not stripped.endswith(")"):
        return text
    open_paren = stripped.rfind("(")
    if open_paren < 0 or stripped.find(")", open_paren + 1) != len(stripped) - 1:
        return text
    return stripped[:open_paren].rstrip()


def strip_html_tags(raw: str) -> str:
    """Replace closed non-empty ``<...>`` tags with a single space."""
    cursor = _ForwardCursor(raw)

    def end_of(_s: int, after: int) -> int | None:
        gt = cursor.find_char(">", after)
        return gt + 1 if gt > after else None

    return _scan(raw, _LT_OPEN, end_of, replacement=" ")


def strip_parentheticals(text: str) -> str:
    """Replace every balanced parenthetical span with a single space."""
    kept: list[str] = []
    opens: list[int] = []
    for char in text:
        if char == "(":
            opens.append(len(kept))
            kept.append(char)
        elif char == ")" and opens:
            del kept[opens.pop() :]
            kept.append(" ")
        else:
            kept.append(char)
    return "".join(kept)
