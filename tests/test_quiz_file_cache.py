from __future__ import annotations

import hashlib
import os
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import threading
import time
import unittest
from contextlib import closing
from pathlib import Path

from tests import quiz_file_cache
from tests.test_daily_puzzles_runner import build_test_database

ROOT = Path(__file__).resolve().parent.parent
SEED = "web-launch-v1"
DAYS = ("2026-05-21", "2026-05-22")

QUIZ_WORKER = """
import hashlib, json, sqlite3, sys, time
from pathlib import Path
from tests import daily_fixtures
database, start, days = sys.argv[1], Path(sys.argv[2]), sys.argv[3:]
connection = sqlite3.connect(database)
while not start.exists():
    time.sleep(0.005)
for day in days:
    quiz = daily_fixtures._generate_quiz_once(connection, day, "web-launch-v1", None, False)
    print(day, hashlib.sha256(json.dumps(quiz, sort_keys=True).encode()).hexdigest())
"""

SLOW_WORKER = """
import hashlib, sys, time
from pathlib import Path
from tests import quiz_file_cache
directory, start, size = Path(sys.argv[1]), Path(sys.argv[2]), int(sys.argv[3])
while not start.exists():
    time.sleep(0.005)
def generate():
    time.sleep(0.5)
    return bytes(range(256)) * (size // 256)
print(hashlib.sha256(quiz_file_cache.load_or_generate(directory, "same-key", generate)).hexdigest())
"""


def _stop_worker(worker: subprocess.Popen) -> None:
    if worker.poll() is None:
        worker.terminate()
        try:
            worker.wait(timeout=5)
        except subprocess.TimeoutExpired:
            worker.kill()
            worker.wait(timeout=5)
    for stream in (worker.stdout, worker.stderr):
        if stream is not None:
            stream.close()


def _start_workers(
    test: unittest.TestCase,
    script: str,
    directory: Path,
    arguments: list[list[str]],
) -> tuple[Path, list[subprocess.Popen]]:
    start = directory.parent / "start"
    env = {
        **os.environ,
        quiz_file_cache.CACHE_DIR_ENV: str(directory),
        "PYTHONPATH": str(ROOT),
    }
    workers: list[subprocess.Popen] = []
    for argv in arguments:
        worker = subprocess.Popen(
            [sys.executable, "-c", script, *argv],
            cwd=ROOT,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
        )
        test.addCleanup(_stop_worker, worker)
        workers.append(worker)
    return start, workers


def _finish(test: unittest.TestCase, workers: list[subprocess.Popen]) -> list[str]:
    outputs = []
    try:
        for worker in workers:
            stdout, stderr = worker.communicate(timeout=300)
            test.assertEqual(worker.returncode, 0, stderr)
            outputs.append(stdout)
    except BaseException:
        for worker in workers:
            _stop_worker(worker)
        raise
    return outputs


class QuizFileCacheProcessTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.directory = self.root / "quiz-cache"
        self.directory.mkdir()

    def test_four_processes_generate_each_quiz_once(self):
        database = self.root / "kpop.db"
        build_test_database(database).close()
        start, workers = _start_workers(
            self,
            QUIZ_WORKER,
            self.directory,
            [[str(database), str(self.root / "start"), *(DAYS if index % 2 else DAYS[::-1])] for index in range(4)],
        )
        start.touch()
        outputs = _finish(self, workers)

        with closing(sqlite3.connect(database)) as connection:
            content = connection.serialize()
        keys = {quiz_file_cache.quiz_key(content, day, SEED, None, False) for day in DAYS}
        generated = quiz_file_cache.generations(self.directory)
        self.assertEqual(sorted(generated), sorted(keys))
        served = {line for output in outputs for line in output.splitlines()}
        self.assertEqual(sorted(line.split()[0] for line in served), sorted(DAYS))

    def test_two_processes_on_one_key_never_read_a_partial_file(self):
        size = 8 * 1024 * 1024
        expected = hashlib.sha256(bytes(range(256)) * (size // 256)).hexdigest()
        seen: list[str] = []
        done = threading.Event()

        def poll() -> None:
            path = self.directory / "same-key.pickle"
            while not done.is_set():
                try:
                    seen.append(hashlib.sha256(path.read_bytes()).hexdigest())
                except FileNotFoundError:
                    pass
                time.sleep(0.001)

        reader = threading.Thread(target=poll)
        reader.start()
        try:
            start, workers = _start_workers(
                self,
                SLOW_WORKER,
                self.directory,
                [[str(self.directory), str(self.root / "start"), str(size)] for _ in range(2)],
            )
            start.touch()
            outputs = _finish(self, workers)
        finally:
            done.set()
            reader.join()

        self.assertEqual([output.strip() for output in outputs], [expected, expected])
        self.assertEqual(quiz_file_cache.generations(self.directory), ["same-key"])
        self.assertTrue(seen, "the reader never saw the file")
        self.assertEqual(set(seen), {expected})
        self.assertEqual(sorted(path.name for path in self.directory.glob("*.tmp")), [])


class QuizFileCacheTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)

    def test_failed_generation_keeps_nothing_and_runs_again(self):
        def fail() -> bytes:
            raise ValueError("broken database")

        with self.assertRaises(ValueError):
            quiz_file_cache.load_or_generate(self.root, "key", fail)
        self.assertEqual(sorted(path.name for path in self.root.iterdir()), ["key.lock"])
        self.assertEqual(quiz_file_cache.load_or_generate(self.root, "key", lambda: b"quiz"), b"quiz")
        self.assertEqual(quiz_file_cache.load_or_generate(self.root, "key", fail), b"quiz")
        self.assertEqual(quiz_file_cache.generations(self.root), ["key"])

    def test_database_content_changes_the_key(self):
        first, second = self.root / "first.db", self.root / "second.db"
        build_test_database(first).close()
        shutil.copyfile(first, second)
        with closing(sqlite3.connect(first)) as a, closing(sqlite3.connect(second)) as b:
            same = (a.serialize(), b.serialize())
            b.execute("CREATE TABLE extra (id INTEGER)")
            b.commit()
            changed = b.serialize()
        key = quiz_file_cache.quiz_key(same[0], DAYS[0], SEED, None, False)
        self.assertEqual(quiz_file_cache.quiz_key(same[1], DAYS[0], SEED, None, False), key)
        self.assertNotEqual(quiz_file_cache.quiz_key(changed, DAYS[0], SEED, None, False), key)

    def test_each_argument_changes_the_key(self):
        base = (b"database", DAYS[0], SEED, None, False)
        variants = [
            (b"database", DAYS[1], SEED, None, False),
            (b"database", DAYS[0], "other-seed", None, False),
            (b"database", DAYS[0], SEED, 20, False),
            (b"database", DAYS[0], SEED, None, True),
        ]
        keys = {quiz_file_cache.quiz_key(*arguments, generator="code") for arguments in (base, *variants)}
        self.assertEqual(len(keys), 5)
        self.assertNotEqual(
            quiz_file_cache.quiz_key(*base, generator="code"),
            quiz_file_cache.quiz_key(*base, generator="changed code"),
        )

    def test_generator_digest_follows_the_quiz_code_only(self):
        modules = quiz_file_cache.generator_modules()
        for module in ("quiz_generator", "quiz_session", "quiz_schema", "quiz_utils", "web_publish"):
            self.assertIn(module, modules)
        for module in ("strands_generator", "word_search_generator", "daily_puzzles_runner"):
            self.assertNotIn(module, modules)

        package = self.root / quiz_file_cache.PACKAGE
        shutil.copytree(quiz_file_cache.PACKAGE_DIR, package, ignore=shutil.ignore_patterns("__pycache__"))
        original = quiz_file_cache.generator_digest()
        self.assertEqual(quiz_file_cache.generator_digest(package), original)

        def digest_after(module: str, edit) -> str:
            path = package / f"{module}.py"
            source = path.read_text(encoding="utf-8")
            path.write_text(edit(source), encoding="utf-8")
            try:
                return quiz_file_cache.generator_digest(package)
            finally:
                path.write_text(source, encoding="utf-8")

        call = "validate_quiz_sessions(sessions, enriched_sessions)"
        runner_source = (package / "daily_puzzles_runner.py").read_text(encoding="utf-8")
        self.assertIn(call, runner_source)
        self.assertIn("create_daily_sessions,", runner_source)

        def append(source: str) -> str:
            return source + "\nCHANGED = True\n"

        self.assertNotEqual(digest_after("quiz_utils", append), original)
        self.assertNotEqual(digest_after("quiz_session", append), original)
        self.assertNotEqual(
            digest_after(
                "daily_puzzles_runner",
                lambda source: source.replace(call, "validate_quiz_sessions(enriched_sessions, sessions)"),
            ),
            original,
        )
        self.assertNotEqual(
            digest_after(
                "daily_puzzles_runner",
                lambda source: source.replace("create_daily_sessions,", "create_decade_sessions as create_daily_sessions,"),
            ),
            original,
        )
        self.assertEqual(digest_after("strands_generator", append), original)
        self.assertEqual(digest_after("daily_puzzles_runner", append), original)


if __name__ == "__main__":
    unittest.main()
