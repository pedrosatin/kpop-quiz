"""Pytest hooks for the Python verification job.

Imports the Hypothesis profile so xdist workers and the controller share the
same derandomized seed and deadline as ``python -m unittest``.

The controller also creates the quiz cache directory of the run (see
``tests.quiz_file_cache``) before the xdist workers start, so every worker
inherits it through ``KPOP_TEST_QUIZ_CACHE``. The run summary counts the
quiz generations, and the directory goes away when the run ends. A directory
already named in the environment is kept, and serves later runs.
"""

from __future__ import annotations

import os
import shutil
import tempfile
from collections import Counter
from contextlib import suppress
from importlib import import_module
from pathlib import Path

import pytest

from tests import quiz_file_cache
from tests.pytest_shard import SHARD_ENV, shard_items

# Side effect: register and load the parser-ci profile when Hypothesis is in
# the environment (requirements-ci.txt). Harmless when it is absent.
with suppress(ImportError):
    import_module("tests.hypothesis_profile")

_quiz_directory = pytest.StashKey[str]()
_owned = pytest.StashKey[bool]()


def pytest_configure(config: pytest.Config) -> None:
    if hasattr(config, "workerinput"):
        return
    directory = os.environ.get(quiz_file_cache.CACHE_DIR_ENV)
    config.stash[_owned] = not directory
    if not directory:
        directory = tempfile.mkdtemp(prefix="kpop_quiz_cache_")
        os.environ[quiz_file_cache.CACHE_DIR_ENV] = directory
    config.stash[_quiz_directory] = directory


def pytest_collection_modifyitems(items: list[pytest.Item]) -> None:
    shard = os.environ.get(SHARD_ENV)
    if shard:
        items[:] = shard_items(items, shard)


def pytest_terminal_summary(terminalreporter, config: pytest.Config) -> None:
    directory = config.stash.get(_quiz_directory, None)
    if directory is None:
        return
    counts = Counter(quiz_file_cache.generations(Path(directory)))
    repeated = sum(1 for count in counts.values() if count > 1)
    terminalreporter.write_line(
        f"quiz cache: {sum(counts.values())} generations for {len(counts)} keys"
        f" ({repeated} generated more than once)"
    )


def pytest_unconfigure(config: pytest.Config) -> None:
    directory = config.stash.get(_quiz_directory, None)
    if directory is None or not config.stash.get(_owned, False):
        return
    os.environ.pop(quiz_file_cache.CACHE_DIR_ENV, None)
    shutil.rmtree(directory, ignore_errors=True)
