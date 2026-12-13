"""Daily sets generated once per test process and copied into each test.

A run of the daily runner generates every game of the day, and the quiz
takes most of it (about two seconds a day, mostly validating each session
against its dataset). The tests of promotion, rollback and omission need a
valid set to start from and a run in which only the game under test fails,
not a new generation of everything:

- ``published_set`` copies into the test a set published by real runs,
  made once per process in a temporary directory;
- ``reuse_quiz`` serves the quiz of a run from a copy generated once per
  database content, arguments and generator source, so the run under test
  still generates, checks and publishes the other games for real.

Each test gets its own copy of both, and nothing a test changes reaches
another one. The generation and determinism tests do not use this module,
and each flow keeps at least one test that generates for real.

The quiz copy also goes to a file (``tests.quiz_file_cache``), so the
pytest-xdist workers of a run generate each quiz once between them, not once
each. ``tests/conftest.py`` creates the directory of the run, hands it to the
workers in ``KPOP_TEST_QUIZ_CACHE`` and counts the generations in the run
summary; ``python -m unittest`` without the variable keeps the files in a
directory of its own process. A directory already named in the variable is
kept after the run, and later runs reuse what it holds.

The file key covers the database content (``Connection.serialize``, schema
included), the arguments of ``_generate_quiz`` and the source of the
generator: the runner functions that build the quiz, the module-level names
they read, and every ``kpop_scraping`` module they import, followed through
its own imports. A change to any of them names a new file. A file is written
beside its final name and moved there with ``os.replace``, so a reader finds
the whole quiz or nothing; a lock file per key makes a second worker asking
for the same key wait and read the file instead of generating it again.

The daily runner fixture database does not hold a roster that fills a 9x9
Strands grid, so ``published_set`` and ``reuse_quiz`` stub
``generate_strands_puzzle`` with the schema fixture dated to the request.
Tests that exercise a Strands miss patch the generator themselves.
"""

from __future__ import annotations

import copy
import hashlib
import io
import json
import pickle
import shutil
import sqlite3
import tempfile
import unittest
from contextlib import redirect_stderr
from datetime import date
from pathlib import Path
from typing import Any
from collections.abc import Callable
from unittest.mock import patch

from kpop_scraping import daily_puzzles_runner
from kpop_scraping.daily_puzzles_runner import run_daily_puzzles
from kpop_scraping.strands_schema import compute_strands_puzzle_id, validate_strands_puzzle
from tests import quiz_file_cache

_real_generate_quiz = daily_puzzles_runner._generate_quiz
_workspace: tempfile.TemporaryDirectory | None = None
_sets: dict[tuple, tuple[Path, list[dict[str, Any]]]] = {}
_quizzes: dict[str, bytes] = {}
_STRANDS_FIXTURE = Path(__file__).resolve().parent / "fixtures" / "strands_puzzle_valid.json"
_strands_template: dict[str, Any] | None = None


def strands_puzzle_for(reference_date: str | date) -> dict[str, Any]:
    """Return the Strands schema fixture sealed for ``reference_date``."""
    global _strands_template
    if _strands_template is None:
        _strands_template = json.loads(_STRANDS_FIXTURE.read_text(encoding="utf-8"))
        validate_strands_puzzle(_strands_template)
    day = reference_date.isoformat() if isinstance(reference_date, date) else reference_date
    payload = copy.deepcopy(_strands_template)
    payload["reference_date"] = day
    payload["puzzle_id"] = compute_strands_puzzle_id(payload)
    validate_strands_puzzle(payload)
    return payload


def _stub_strands_puzzle(connection, seed, reference_date=None, **kwargs):
    del connection, seed, kwargs
    if reference_date is None:
        raise ValueError("strands fixture stub needs a reference_date")
    return strands_puzzle_for(reference_date)


def _root() -> Path:
    # Removed when the process exits (TemporaryDirectory's finalizer).
    global _workspace
    if _workspace is None:
        _workspace = tempfile.TemporaryDirectory(prefix="daily_fixtures_")
    return Path(_workspace.name)


def _digest(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _quiz_directory() -> Path:
    shared = quiz_file_cache.shared_directory()
    if shared is not None:
        return shared
    directory = _root() / "quiz"
    directory.mkdir(exist_ok=True)
    return directory


def _generate_quiz_once(
    connection: sqlite3.Connection,
    iso_date: str,
    base_seed: str,
    timer_seconds: int | None,
    related_clues: bool,
) -> dict[str, Any]:
    """``_generate_quiz`` keyed by the database content, arguments and code.

    A test that changes its database gets a quiz generated from the change.
    """
    key = quiz_file_cache.quiz_key(
        connection.serialize(), iso_date, base_seed, timer_seconds, related_clues
    )
    if key not in _quizzes:
        _quizzes[key] = quiz_file_cache.load_or_generate(
            _quiz_directory(),
            key,
            lambda: pickle.dumps(
                _real_generate_quiz(connection, iso_date, base_seed, timer_seconds, related_clues)
            ),
        )
    return pickle.loads(_quizzes[key])  # noqa: S301  # test-only local fixture cache serialized by _generate_quiz_once


def reuse_quiz(test: unittest.TestCase) -> None:
    """Serve the quiz of every run in ``test`` from ``_generate_quiz_once``."""
    test.enterContext(patch.object(daily_puzzles_runner, "_generate_quiz", _generate_quiz_once))
    test.enterContext(
        patch.object(daily_puzzles_runner, "generate_strands_puzzle", _stub_strands_puzzle)
    )


def _rebased(value: Any, source: str, target: str) -> Any:
    if isinstance(value, str):
        return value.replace(source, target)
    if isinstance(value, dict):
        return {key: _rebased(item, source, target) for key, item in value.items()}
    if isinstance(value, list):
        return [_rebased(item, source, target) for item in value]
    return value


def published_set(
    target: Path,
    database: Path,
    *runs: dict[str, Any],
    seed: Callable[[Path], None] | None = None,
) -> list[dict[str, Any]]:
    """Copy into ``target`` the set that ``runs`` publish from ``database``.

    Each run is the keyword arguments of one ``run_daily_puzzles`` call
    after ``database`` and ``output_dir``; ``seed`` writes files into the
    empty output directory before the first run. The set is generated once
    per process for the same database content, runs and seed, with the quiz
    of ``reuse_quiz``. Returns the result of each run, with paths pointing
    at ``target``.
    """
    if seed is not None and "<" in seed.__qualname__:
        raise ValueError("seed must be a named function: its name keys the set")
    key = (
        _digest(Path(database).read_bytes()),
        tuple(tuple(sorted(run.items())) for run in runs),
        None if seed is None else f"{seed.__module__}.{seed.__qualname__}",
    )
    if key not in _sets:
        work = Path(tempfile.mkdtemp(dir=_root()))
        source = work / "data"
        source.mkdir()
        if seed is not None:
            seed(source)
        results = []
        with patch.object(daily_puzzles_runner, "_generate_quiz", _generate_quiz_once), \
                patch.object(daily_puzzles_runner, "generate_strands_puzzle", _stub_strands_puzzle), \
                redirect_stderr(io.StringIO()):
            for run in runs:
                results.append(run_daily_puzzles(database=database, output_dir=source, **run))
        _sets[key] = (source, results)
    source, results = _sets[key]
    shutil.copytree(source, target, dirs_exist_ok=True)
    return _rebased(results, str(source), str(target))
