"""Enclosing-symbol lookup for anchoring metric findings without a function name."""

from __future__ import annotations

import re
from pathlib import Path

_JS_SYMBOLS = (
    re.compile(r"\bfunction\s*\*?\s*([\w$]+)"),
    re.compile(r"\b(?:const|let|var)\s+([\w$]+)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:function\b|\(|[\w$]+\s*=>)"),
    re.compile(r"^\s*(?:(?:public|private|protected|static|async|get|set)\s+)*([\w$]+)\s*\([^)]*\)\s*(?::\s*[^{]+)?\{\s*$"),
)
_PY_SYMBOL = re.compile(r"^\s*(?:async\s+)?(?:def|class)\s+(\w+)")
_NOT_SYMBOLS = frozenset({"if", "for", "while", "switch", "catch", "with", "return", "function"})


def enclosing_symbol(path: Path, line: int) -> str | None:
    """Nearest declaration at or above `line`, a position-independent anchor for findings that name no symbol."""
    try:
        lines = path.read_text(encoding="utf-8").splitlines()
    except (OSError, UnicodeDecodeError):
        return None
    patterns = (_PY_SYMBOL,) if path.suffix == ".py" else _JS_SYMBOLS
    for text in reversed(lines[: max(line, 0)]):
        for pattern in patterns:
            match = pattern.search(text)
            if match and match.group(1) not in _NOT_SYMBOLS:
                return match.group(1)
    return None


def symbol_subject(message: str, normalized: str, path: Path, line: int) -> str | None:
    """Metric findings without a function name would let one function's regression hide behind another's improvement."""
    if normalized == message:
        return None
    symbol = enclosing_symbol(path, line)
    return None if symbol is None else f"{normalized}@{symbol}"
