import hashlib
import json
import sqlite3
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from kpop_scraping import web_publish
from kpop_scraping.code_groups_cli import generate as generate_code_groups_puzzle
from kpop_scraping.code_groups_cli import validate as validate_code_groups_puzzle
from kpop_scraping.connections_schema import validate_connections_puzzle
from kpop_scraping.grid_schema import validate_intersection_grid
from kpop_scraping.name_guess_schema import validate_name_guess_puzzle
from kpop_scraping.strands_schema import validate_strands_puzzle
from kpop_scraping.timeline_schema import validate_timeline_puzzle
from kpop_scraping.word_search_schema import validate_word_search_puzzle
from tests.daily_fixtures import strands_puzzle_for
from tests.test_word_search_schema import plant_repeated_word
from kpop_scraping.daily_set import daily_set, write_daily_set
from kpop_scraping.web_publish import (
    CODE_GROUPS_DAILY_FILENAME,
    CONNECTIONS_DAILY_FILENAME,
    GRID_DAILY_FILENAME,
    NAME_GUESS_DAILY_FILENAME,
    STRANDS_DAILY_FILENAME,
    TIMELINE_DAILY_FILENAME,
    WORD_SEARCH_DAILY_FILENAME,
    build_manifest,
    create_daily_sessions,
    create_decade_sessions,
    main,
    parse_daily_date,
    publish,
    verify,
)
from kpop_scraping.quiz_generator import generate_dataset
from kpop_scraping.quiz_models import InsufficientQuestionsError
from kpop_scraping.quiz_schema import validate_session
from tests.test_grid_schema import sample_intersection_grid
from tests.test_quiz_generator import build_quiz_database


# Frozen copies of a published day: the base quiz sessions and four daily
# boards. The tests must not depend on the files the daily cron publishes,
# because a day may go out without any one of its games.
FIXTURES = Path(__file__).parent / "fixtures" / "web_publish"
PUBLISHED = Path(__file__).parents[1] / "web" / "public" / "data"


def build_code_groups_puzzle(seed: str = "kpop-code-groups-daily-2026-10-12"):
    """Generate a valid group code pilot payload from a minimal accepted catalog."""
    connection = sqlite3.connect(":memory:")
    try:
        connection.executescript(
            """
            CREATE TABLE source_pages(id INTEGER, wikidata_id TEXT, title TEXT);
            CREATE TABLE catalog_entries(
                source_page_id INTEGER, analyzed_wikidata_id TEXT, state TEXT,
                type_check_id INTEGER
            );
            CREATE TABLE wikidata_type_checks(
                id INTEGER, wikidata_id TEXT, external_revision_id INTEGER,
                instance_of_json TEXT
            );
            """
        )
        for i in range(1, 8):
            connection.execute("INSERT INTO source_pages VALUES (?, ?, ?)", (i, f"Q{i}", f"Group {i}"))
            connection.execute(
                "INSERT INTO catalog_entries VALUES (?, ?, ?, ?)", (i, f"Q{i}", "accepted", i)
            )
            connection.execute(
                "INSERT INTO wikidata_type_checks VALUES (?, ?, ?, ?)",
                (i, f"Q{i}", 100 + i, '["Q215380"]'),
            )
        return generate_code_groups_puzzle(
            connection, seed=seed, reference_date=date(2026, 10, 12)
        )
    finally:
        connection.close()


class WebPublishTests(unittest.TestCase):
    def sessions(self):
        return json.loads((FIXTURES / "sessions.json").read_text(encoding="utf-8"))

    def valid_grid(self):
        return sample_intersection_grid()

    def connections(self):
        return json.loads((FIXTURES / CONNECTIONS_DAILY_FILENAME).read_text(encoding="utf-8"))

    def name_guess(self):
        return json.loads((FIXTURES / NAME_GUESS_DAILY_FILENAME).read_text(encoding="utf-8"))

    def word_search(self):
        return json.loads((FIXTURES / WORD_SEARCH_DAILY_FILENAME).read_text(encoding="utf-8"))

    def timeline(self):
        return json.loads((FIXTURES / TIMELINE_DAILY_FILENAME).read_text(encoding="utf-8"))

    def code_groups(self, seed: str = "kpop-code-groups-daily-2026-10-12"):
        return build_code_groups_puzzle(seed)

    def strands(self, reference_date: str = "2026-10-20"):
        return strands_puzzle_for(reference_date)

    def test_publishes_and_verifies_canonical_artifacts(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            verify(output)
            self.assertEqual((output / "manifest-v2.json").read_bytes()[-1:], b"\n")
            manifest = json.loads((output / "manifest-v2.json").read_text())
            for locale, item in manifest["sessions"].items():
                self.assertEqual(item["path"], f"session.{locale}.{item['sha256']}.json")
                self.assertTrue((output / item["path"]).is_file())

    def test_new_publication_keeps_files_referenced_by_previous_manifest(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            sessions = self.sessions()
            publish(output, sessions)
            previous = json.loads((output / "manifest-v2.json").read_text())
            previous_files = {
                locale: (output / item["path"]).read_bytes()
                for locale, item in previous["sessions"].items()
            }
            for mode in ("assisted", "standard", "expert"):
                sessions[f"en.{mode}"]["config"]["seed"] = "next-release"
                sessions[f"en.{mode}"]["session_id"] = str(
                    {"assisted": 1, "standard": 2, "expert": 3}[mode]
                ) * 64
            publish(output, sessions)
            for locale, content in previous_files.items():
                self.assertEqual((output / previous["sessions"][locale]["path"]).read_bytes(), content)

    def test_interrupted_publication_leaves_previous_manifest_readable(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            sessions = self.sessions()
            publish(output, sessions)
            previous_manifest = (output / "manifest-v2.json").read_bytes()
            for mode in ("assisted", "standard", "expert"):
                sessions[f"pt-BR.{mode}"]["config"]["seed"] = "next-release"
            original_write = web_publish.write_json_atomic
            writes = 0

            def fail_during_session_writes(*args, **kwargs):
                nonlocal writes
                writes += 1
                if writes == 2:
                    raise OSError("simulated write failure")
                return original_write(*args, **kwargs)

            with (
                patch("kpop_scraping.web_publish.write_json_atomic", side_effect=fail_during_session_writes),
                self.assertRaisesRegex(OSError, "simulated"),
            ):
                publish(output, sessions)
            self.assertEqual((output / "manifest-v2.json").read_bytes(), previous_manifest)
            verify(output)

    def test_rejects_locale_mismatch(self):
        sessions = self.sessions()
        sessions["en.standard"] = sessions["pt-BR.standard"]
        with self.assertRaisesRegex(ValueError, "language"):
            build_manifest(sessions)

    def test_rejects_dataset_version_mismatch(self):
        sessions = self.sessions()
        sessions["en.standard"]["dataset_version"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "one dataset"):
            build_manifest(sessions)

    def test_allows_relevance_specific_mode_questions_but_requires_one_seed(self):
        sessions = self.sessions()
        sessions["en.expert"]["questions"][0], sessions["en.expert"]["questions"][1] = (
            sessions["en.expert"]["questions"][1],
            sessions["en.expert"]["questions"][0],
        )
        build_manifest(sessions)
        sessions["en.expert"]["questions"][2]["prompt"] = "Schema-valid corruption"
        with self.assertRaisesRegex(ValueError, "questions"):
            build_manifest(sessions)

        sessions = self.sessions()
        sessions["en.assisted"]["config"]["seed"] = "another-round"
        with self.assertRaisesRegex(ValueError, "seed"):
            build_manifest(sessions)

    def test_rejects_changed_common_question_when_mode_pools_differ(self):
        sessions = self.sessions()
        sessions["en.expert"]["questions"][0]["semantic_id"] = "f" * 64
        with self.assertRaisesRegex(ValueError, "questions"):
            build_manifest(sessions)

    def test_verify_detects_changed_session(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            manifest = json.loads((output / "manifest-v2.json").read_text())
            session_path = output / manifest["sessions"]["en.standard"]["path"]
            payload = json.loads(session_path.read_text())
            payload["config"]["seed"] = "changed"
            session_path.write_text(json.dumps(payload))
            with self.assertRaisesRegex(ValueError, "manifest|session"):
                verify(output)

    def test_invalid_input_does_not_replace_existing_artifacts(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            before = {path.name: path.read_bytes() for path in output.iterdir()}
            sessions = self.sessions()
            sessions["en.standard"]["questions"] = []
            with self.assertRaises(ValueError):
                publish(output, sessions)
            self.assertEqual(
                before,
                {path.name: path.read_bytes() for path in output.iterdir()},
            )

    def test_verify_rejects_missing_or_swapped_session(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            manifest = json.loads((output / "manifest-v2.json").read_text())
            (output / manifest["sessions"]["en.standard"]["path"]).unlink()
            with self.assertRaisesRegex(ValueError, "cannot read session"):
                verify(output)
            publish(output, self.sessions())
            manifest = json.loads((output / "manifest-v2.json").read_text())
            en_path = output / manifest["sessions"]["en.standard"]["path"]
            pt_path = output / manifest["sessions"]["pt-BR.standard"]["path"]
            en_path.write_bytes(pt_path.read_bytes())
            with self.assertRaisesRegex(ValueError, "language"):
                verify(output)

    def test_cli_requires_a_complete_source(self):
        with tempfile.TemporaryDirectory() as directory:
            self.assertEqual(main(["--output-dir", directory]), 1)

    def test_checked_in_fixtures_are_valid(self):
        for session in self.sessions().values():
            validate_session(session)
        validate_connections_puzzle(self.connections())
        validate_name_guess_puzzle(self.name_guess())
        validate_word_search_puzzle(self.word_search())
        validate_timeline_puzzle(self.timeline())

    def test_checked_in_grid_from_2026_09_26_is_known_invalid(self):
        grid_path = PUBLISHED / GRID_DAILY_FILENAME
        if not grid_path.is_file():
            # A daily set publishes without grid.daily.json when the fill fails
            # and no valid previous grid exists; the grid page reports the
            # artifact as missing. Nothing is checked in, so nothing to assert.
            return
        grid = json.loads(grid_path.read_text(encoding="utf-8"))
        if (
            grid["reference_date"] == "2026-09-26"
            and "has_member" in {crit["category"] for crit in grid["row_criteria"]}
            and "has_member" in {crit["category"] for crit in grid["col_criteria"]}
        ):
            with self.assertRaisesRegex(ValueError, "must not share categories"):
                validate_intersection_grid(grid)
        else:
            validate_intersection_grid(grid)

    def test_daily_sessions_determinism_same_date_repeats_hashes(self):
        connection = build_quiz_database()
        try:
            dataset, _ = generate_dataset(connection)
        finally:
            connection.close()

        sessions_a = create_daily_sessions(dataset, "2026-09-16")
        sessions_b = create_daily_sessions(dataset, "2026-09-16")

        self.assertEqual(sessions_a.keys(), sessions_b.keys())
        for key in sessions_a:
            self.assertEqual(sessions_a[key]["session_id"], sessions_b[key]["session_id"])
            hash_a = hashlib.sha256(web_publish._session_bytes(sessions_a[key])).hexdigest()
            hash_b = hashlib.sha256(web_publish._session_bytes(sessions_b[key])).hexdigest()
            self.assertEqual(hash_a, hash_b)
            self.assertEqual(sessions_a[key]["config"]["seed"], "kpop-daily-2026-09-16")

    def test_daily_sessions_different_dates_produce_different_sessions(self):
        connection = build_quiz_database()
        try:
            dataset, _ = generate_dataset(connection)
        finally:
            connection.close()

        sessions_day1 = create_daily_sessions(dataset, "2026-09-16")
        sessions_day2 = create_daily_sessions(dataset, "2026-09-17")

        for key in sessions_day1:
            self.assertNotEqual(
                sessions_day1[key]["session_id"],
                sessions_day2[key]["session_id"],
            )
            hash1 = hashlib.sha256(web_publish._session_bytes(sessions_day1[key])).hexdigest()
            hash2 = hashlib.sha256(web_publish._session_bytes(sessions_day2[key])).hexdigest()
            self.assertNotEqual(hash1, hash2)

    def test_decade_sessions_skip_only_decades_with_too_few_questions(self):
        with patch(
            "kpop_scraping.web_publish.create_session",
            side_effect=InsufficientQuestionsError("not enough questions"),
        ):
            self.assertEqual(create_decade_sessions({}, "test-seed"), {})

    def test_decade_sessions_propagate_unexpected_validation_errors(self):
        with patch(
            "kpop_scraping.web_publish.create_session",
            side_effect=ValueError("invalid session"),
        ), self.assertRaisesRegex(ValueError, "invalid session"):
            create_decade_sessions({}, "test-seed")

    def test_manifest_and_publish_with_base_and_daily_sessions(self):
        connection = build_quiz_database()
        try:
            dataset, _ = generate_dataset(connection)
        finally:
            connection.close()

        base = {
            f"{locale}.{difficulty}": web_publish.create_session(
                dataset,
                web_publish.QuizConfig(locale, "test-seed", play_mode=difficulty),
            )
            for locale in web_publish.LOCALES
            for difficulty in web_publish.DIFFICULTIES
        }
        daily = create_daily_sessions(dataset, "2026-09-16")
        all_sessions = {**base, **daily}

        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, all_sessions)
            verify(output)
            manifest = json.loads((output / "manifest-v2.json").read_text())
            self.assertEqual(len(manifest["sessions"]), 12)
            for key in all_sessions:
                self.assertIn(key, manifest["sessions"])
                item = manifest["sessions"][key]
                self.assertEqual(item["path"], f"session.{key}.{item['sha256']}.json")
                self.assertTrue((output / item["path"]).is_file())

    def test_cli_supports_date_option(self):
        connection = build_quiz_database()
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            db_path = root / "test.db"
            disk = sqlite3.connect(db_path)
            try:
                connection.backup(disk)
            finally:
                disk.close()
                connection.close()

            output = root / "web_data"
            code = main(["--database", str(db_path), "--output-dir", str(output), "--date", "2026-09-16"])
            self.assertEqual(code, 0)
            verify(output)
            manifest = json.loads((output / "manifest-v2.json").read_text())
            self.assertIn("daily.pt-BR.standard", manifest["sessions"])
            self.assertIn("pt-BR.standard", manifest["sessions"])

    def test_parse_daily_date_validation(self):
        self.assertEqual(parse_daily_date("2026-09-16"), "2026-09-16")
        self.assertRegex(parse_daily_date(None), r"^\d{4}-\d{2}-\d{2}$")
        with self.assertRaises(ValueError):
            parse_daily_date("2026-9-16")
        with self.assertRaises(ValueError):
            parse_daily_date("invalid-date")
        with self.assertRaises(ValueError):
            parse_daily_date("2026-02-30")

    def test_verify_validates_existing_grid_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), grid=self.valid_grid())
            verify(output)
            verify(output, require_grid=True)

    def test_verify_rejects_corrupted_grid_json(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            (output / GRID_DAILY_FILENAME).write_text("{corrupt json", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "cannot read grid artifact"):
                verify(output)

    def test_verify_rejects_invalid_grid_schema(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            (output / GRID_DAILY_FILENAME).write_text(
                json.dumps({"schema_version": "invalid"}), encoding="utf-8"
            )
            with self.assertRaises(ValueError):
                verify(output)

    def test_verify_fails_when_grid_required_and_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            with self.assertRaisesRegex(ValueError, "missing required grid artifact"):
                verify(output, require_grid=True)

    def test_verify_permits_missing_grid_when_require_grid_is_false(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            verify(output, require_grid=False)
            verify(output)

    def test_publish_with_grid_writes_atomically_and_verifies_with_require_grid(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), grid=self.valid_grid())
            grid_path = output / GRID_DAILY_FILENAME
            self.assertTrue(grid_path.is_file())
            self.assertEqual(grid_path.read_bytes()[-1:], b"\n")
            verify(output, require_grid=True)

    def test_publish_with_invalid_grid_fails_before_creating_grid_file(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            invalid_grid = {"schema_version": "invalid"}
            with self.assertRaises(ValueError):
                publish(output, self.sessions(), grid=invalid_grid)
            self.assertFalse((output / GRID_DAILY_FILENAME).exists())

    def test_cli_verify_with_require_grid(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            code_missing = main(["--output-dir", str(output), "--verify", "--require-grid"])
            self.assertEqual(code_missing, 1)

            publish(output, self.sessions(), grid=self.valid_grid())
            code_present = main(["--output-dir", str(output), "--verify", "--require-grid"])
            self.assertEqual(code_present, 0)

    def test_cli_require_grid_without_verify_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            code = main(["--output-dir", str(output), "--require-grid"])
            self.assertEqual(code, 1)

    def test_verify_validates_existing_connections_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), connections=self.connections())
            verify(output)
            verify(output, require_connections=True)

    def test_verify_detects_corrupted_or_invalid_connections_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            (output / CONNECTIONS_DAILY_FILENAME).write_text("{corrupt json", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "cannot read connections artifact"):
                verify(output)

            (output / CONNECTIONS_DAILY_FILENAME).write_text(
                json.dumps({"schema_version": "invalid"}), encoding="utf-8"
            )
            with self.assertRaises(ValueError):
                verify(output)

    def test_verify_require_connections_fails_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            with self.assertRaisesRegex(ValueError, "missing required connections artifact"):
                verify(output, require_connections=True)

    def test_verify_require_connections_false_passes_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            verify(output, require_connections=False)
            verify(output)

    def test_publish_with_connections(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), connections=self.connections())
            conn_path = output / CONNECTIONS_DAILY_FILENAME
            self.assertTrue(conn_path.is_file())
            self.assertEqual(conn_path.read_bytes()[-1:], b"\n")
            verify(output, require_connections=True)

    def test_publish_with_invalid_connections_fails_before_creating_file(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            invalid_connections = {"schema_version": "invalid"}
            with self.assertRaises(ValueError):
                publish(output, self.sessions(), connections=invalid_connections)
            self.assertFalse((output / CONNECTIONS_DAILY_FILENAME).exists())

    def test_cli_require_connections_without_verify_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            code = main(["--output-dir", str(output), "--require-connections"])
            self.assertEqual(code, 1)

    def test_cli_verify_with_require_connections(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            code_missing = main(["--output-dir", str(output), "--verify", "--require-connections"])
            self.assertEqual(code_missing, 1)

            publish(output, self.sessions(), connections=self.connections())
            code_present = main(["--output-dir", str(output), "--verify", "--require-connections"])
            self.assertEqual(code_present, 0)

            publish(output, self.sessions(), grid=self.valid_grid(), connections=self.connections())
            code_both = main(
                ["--output-dir", str(output), "--verify", "--require-grid", "--require-connections"]
            )
            self.assertEqual(code_both, 0)

    def test_publish_writes_the_dated_copy_of_the_connections_board(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            puzzle = self.connections()
            publish(output, self.sessions(), connections=puzzle)
            dated = output / f"connections.{puzzle['reference_date']}.json"
            self.assertEqual(dated.read_bytes(), (output / CONNECTIONS_DAILY_FILENAME).read_bytes())
            self.assertEqual(
                web_publish.connections_archive_filename(puzzle["reference_date"]), dated.name
            )
            verify(output, require_connections=True, require_connections_archive=True)

    def test_dated_connections_copies_accumulate_across_days(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            first = self.connections()
            second = {**first, "reference_date": "2026-12-01"}
            publish(output, self.sessions(), connections=first)
            publish(output, self.sessions(), connections=second)
            names = sorted(path.name for path in output.glob("connections.*-*.json"))
            self.assertEqual(
                names, sorted([f"connections.{first['reference_date']}.json", "connections.2026-12-01.json"])
            )
            verify(output, require_connections_archive=True)

    def test_verify_requires_the_dated_copy_only_when_asked(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            puzzle = self.connections()
            publish(output, self.sessions(), connections=puzzle)
            (output / f"connections.{puzzle['reference_date']}.json").unlink()
            verify(output, require_connections=True)
            with self.assertRaisesRegex(ValueError, "missing dated copy of connections.daily.json"):
                verify(output, require_connections_archive=True)
            self.assertEqual(
                main(["--output-dir", str(output), "--verify", "--require-connections-archive"]), 1
            )

    def test_verify_rejects_a_dated_copy_of_another_board(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            puzzle = self.connections()
            publish(output, self.sessions(), connections=puzzle)
            dated = output / f"connections.{puzzle['reference_date']}.json"
            other = {**puzzle, "puzzle_id": "f" * 64}
            dated.write_text(json.dumps(other), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "holds another board"):
                verify(output)

    def test_verify_checks_every_dated_copy_in_the_directory(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            puzzle = self.connections()
            publish(output, self.sessions(), connections=puzzle)
            wrong_day = output / "connections.2026-01-02.json"
            wrong_day.write_text(json.dumps(puzzle), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "connections.2026-01-02.json.*not the date in its name"):
                verify(output)
            wrong_day.write_text(json.dumps({"schema_version": "invalid"}), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "connections.2026-01-02.json"):
                verify(output)
            wrong_day.unlink()
            (output / "connections.2026-01-02.json.tmp").write_text("{}", encoding="utf-8")
            verify(output)

    def test_verify_keeps_dated_copies_when_the_day_omits_connections(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            previous = self.connections()
            publish(output, self.sessions(), connections=previous)
            previous_dated = output / f"connections.{previous['reference_date']}.json"
            previous_bytes = previous_dated.read_bytes()
            write_daily_set(
                output, daily_set("2026-12-01", {"connections": "generation failed"})
            )
            (output / CONNECTIONS_DAILY_FILENAME).unlink()
            verify(output, require_connections_archive=True)
            self.assertEqual(previous_dated.read_bytes(), previous_bytes)

    def test_verify_rejects_dated_copy_of_published_day_without_daily(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            puzzle = self.connections()
            publish(output, self.sessions(), connections=puzzle)
            day = puzzle["reference_date"]
            write_daily_set(output, daily_set(day, {"connections": "generation failed"}))
            (output / CONNECTIONS_DAILY_FILENAME).unlink()
            with self.assertRaisesRegex(
                ValueError,
                rf"connections\.{day}\.json is present without .*connections\.daily\.json",
            ):
                verify(output)

        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            grid = self.valid_grid()
            publish(output, self.sessions(), grid=grid)
            day = grid["reference_date"]
            write_daily_set(output, daily_set(day, {"grid": "generation failed"}))
            (output / GRID_DAILY_FILENAME).unlink()
            with self.assertRaisesRegex(
                ValueError,
                rf"grid\.{day}\.json is present without .*grid\.daily\.json",
            ):
                verify(output)

    def test_publish_writes_dated_copies_for_every_archive_board(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            grid = self.valid_grid()
            connections = self.connections()
            name_guess = self.name_guess()
            word_search = self.word_search()
            timeline = self.timeline()
            code_groups = self.code_groups()
            strands = self.strands()
            publish(
                output,
                self.sessions(),
                grid=grid,
                connections=connections,
                name_guess=name_guess,
                word_search=word_search,
                timeline=timeline,
                code_groups=code_groups,
                strands=strands,
            )
            boards = {
                "grid": (grid, GRID_DAILY_FILENAME),
                "connections": (connections, CONNECTIONS_DAILY_FILENAME),
                "name-guess": (name_guess, NAME_GUESS_DAILY_FILENAME),
                "word-search": (word_search, WORD_SEARCH_DAILY_FILENAME),
                "timeline": (timeline, TIMELINE_DAILY_FILENAME),
                "code-groups": (code_groups, CODE_GROUPS_DAILY_FILENAME),
                "strands": (strands, STRANDS_DAILY_FILENAME),
            }
            for game, (board, daily_name) in boards.items():
                dated = output / web_publish.archive_board_filename(game, board["reference_date"])
                self.assertEqual(dated.read_bytes(), (output / daily_name).read_bytes())
            verify(output, require_daily_archives=True)

    def test_verify_require_daily_archives_needs_every_present_board_copy(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            name_guess = self.name_guess()
            publish(output, self.sessions(), name_guess=name_guess)
            (output / web_publish.archive_board_filename("name-guess", name_guess["reference_date"])).unlink()
            verify(output, require_name_guess=True)
            with self.assertRaisesRegex(ValueError, "missing dated copy of name-guess.daily.json"):
                verify(output, require_daily_archives=True)
            self.assertEqual(
                main(["--output-dir", str(output), "--verify", "--require-daily-archives"]), 1
            )

    def test_cli_require_daily_archives_without_verify_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            code = main(["--output-dir", directory, "--require-daily-archives"])
            self.assertEqual(code, 1)

    def test_cli_require_connections_archive_without_verify_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            code = main(["--output-dir", directory, "--require-connections-archive"])
            self.assertEqual(code, 1)

    def test_verify_validates_existing_name_guess_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), name_guess=self.name_guess())
            verify(output)
            verify(output, require_name_guess=True)

    def test_verify_detects_corrupted_or_invalid_name_guess_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            (output / NAME_GUESS_DAILY_FILENAME).write_text("{corrupt json", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "cannot read name-guess artifact"):
                verify(output)

            (output / NAME_GUESS_DAILY_FILENAME).write_text(
                json.dumps({"schema_version": "invalid"}), encoding="utf-8"
            )
            with self.assertRaises(ValueError):
                verify(output)

    def test_verify_require_name_guess_fails_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            with self.assertRaisesRegex(ValueError, "missing required name-guess artifact"):
                verify(output, require_name_guess=True)

    def test_verify_require_name_guess_false_passes_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            verify(output, require_name_guess=False)
            verify(output)

    def test_publish_with_name_guess(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), name_guess=self.name_guess())
            puzzle_path = output / NAME_GUESS_DAILY_FILENAME
            self.assertTrue(puzzle_path.is_file())
            self.assertEqual(puzzle_path.read_bytes()[-1:], b"\n")
            verify(output, require_name_guess=True)

    def test_publish_with_invalid_name_guess_fails_before_creating_file(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            invalid_puzzle = {"schema_version": "invalid"}
            with self.assertRaises(ValueError):
                publish(output, self.sessions(), name_guess=invalid_puzzle)
            self.assertFalse((output / NAME_GUESS_DAILY_FILENAME).exists())

    def test_cli_require_name_guess_without_verify_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            code = main(["--output-dir", str(output), "--require-name-guess"])
            self.assertEqual(code, 1)

    def test_cli_verify_with_require_name_guess(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            code_missing = main(["--output-dir", str(output), "--verify", "--require-name-guess"])
            self.assertEqual(code_missing, 1)

            publish(output, self.sessions(), name_guess=self.name_guess())
            code_present = main(["--output-dir", str(output), "--verify", "--require-name-guess"])
            self.assertEqual(code_present, 0)

            publish(
                output,
                self.sessions(),
                grid=self.valid_grid(),
                connections=self.connections(),
                name_guess=self.name_guess(),
            )
            code_all = main(
                [
                    "--output-dir",
                    str(output),
                    "--verify",
                    "--require-grid",
                    "--require-connections",
                    "--require-name-guess",
                ]
            )
            self.assertEqual(code_all, 0)

    def test_verify_validates_existing_word_search_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), word_search=self.word_search())
            verify(output)
            verify(output, require_word_search=True)

    def test_verify_detects_corrupted_or_invalid_word_search_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            (output / WORD_SEARCH_DAILY_FILENAME).write_text("{corrupt json", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "cannot read word-search artifact"):
                verify(output)

            (output / WORD_SEARCH_DAILY_FILENAME).write_text(
                json.dumps({"schema_version": "invalid"}), encoding="utf-8"
            )
            with self.assertRaises(ValueError):
                verify(output)

    def test_verify_require_word_search_fails_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            with self.assertRaisesRegex(ValueError, "missing required word-search artifact"):
                verify(output, require_word_search=True)

    def test_verify_require_word_search_false_passes_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            verify(output, require_word_search=False)
            verify(output)

    def test_publish_with_word_search(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), word_search=self.word_search())
            puzzle_path = output / WORD_SEARCH_DAILY_FILENAME
            self.assertTrue(puzzle_path.is_file())
            self.assertEqual(puzzle_path.read_bytes()[-1:], b"\n")
            verify(output, require_word_search=True)

    def test_publish_with_invalid_word_search_fails_before_creating_file(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            invalid_puzzle = {"schema_version": "invalid"}
            with self.assertRaises(ValueError):
                publish(output, self.sessions(), word_search=invalid_puzzle)
            self.assertFalse((output / WORD_SEARCH_DAILY_FILENAME).exists())

    def test_publish_with_word_repeated_in_the_grid_fails_before_creating_file(self):
        for reverse in (False, True):
            with self.subTest(reverse=reverse), tempfile.TemporaryDirectory() as directory:
                output = Path(directory)
                puzzle = self.word_search()
                plant_repeated_word(puzzle, reverse=reverse)
                with self.assertRaisesRegex(ValueError, "appears in the grid outside its declared"):
                    publish(output, self.sessions(), word_search=puzzle)
                self.assertFalse((output / WORD_SEARCH_DAILY_FILENAME).exists())

    def test_cli_require_word_search_without_verify_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            code = main(["--output-dir", str(output), "--require-word-search"])
            self.assertEqual(code, 1)

    def test_cli_verify_with_require_word_search(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            code_missing = main(["--output-dir", str(output), "--verify", "--require-word-search"])
            self.assertEqual(code_missing, 1)

            publish(output, self.sessions(), word_search=self.word_search())
            code_present = main(["--output-dir", str(output), "--verify", "--require-word-search"])
            self.assertEqual(code_present, 0)

            publish(
                output,
                self.sessions(),
                grid=self.valid_grid(),
                connections=self.connections(),
                name_guess=self.name_guess(),
                word_search=self.word_search(),
            )
            code_all = main(
                [
                    "--output-dir",
                    str(output),
                    "--verify",
                    "--require-grid",
                    "--require-connections",
                    "--require-name-guess",
                    "--require-word-search",
                ]
            )
            self.assertEqual(code_all, 0)

    def test_verify_validates_existing_timeline_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), timeline=self.timeline())
            verify(output)
            verify(output, require_timeline=True)

    def test_verify_detects_corrupted_or_invalid_timeline_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            (output / TIMELINE_DAILY_FILENAME).write_text("{corrupt json", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "cannot read timeline artifact"):
                verify(output)

            (output / TIMELINE_DAILY_FILENAME).write_text(
                json.dumps({"schema_version": "invalid"}), encoding="utf-8"
            )
            with self.assertRaises(ValueError):
                verify(output)

    def test_verify_require_timeline_fails_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            with self.assertRaisesRegex(ValueError, "missing required timeline artifact"):
                verify(output, require_timeline=True)

    def test_verify_require_timeline_false_passes_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            verify(output, require_timeline=False)
            verify(output)

    def test_publish_with_timeline(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), timeline=self.timeline())
            puzzle_path = output / TIMELINE_DAILY_FILENAME
            self.assertTrue(puzzle_path.is_file())
            self.assertEqual(puzzle_path.read_bytes()[-1:], b"\n")
            payload = json.loads(puzzle_path.read_text(encoding="utf-8"))
            validate_timeline_puzzle(payload)
            verify(output, require_timeline=True)

    def test_publish_with_invalid_timeline_fails_before_creating_file(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            invalid_puzzle = {"schema_version": "invalid"}
            with self.assertRaises(ValueError):
                publish(output, self.sessions(), timeline=invalid_puzzle)
            self.assertFalse((output / TIMELINE_DAILY_FILENAME).exists())

    def test_cli_require_timeline_without_verify_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            code = main(["--output-dir", str(output), "--require-timeline"])
            self.assertEqual(code, 1)

    def test_cli_verify_with_require_timeline(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            code_missing = main(["--output-dir", str(output), "--verify", "--require-timeline"])
            self.assertEqual(code_missing, 1)

            publish(output, self.sessions(), timeline=self.timeline())
            code_present = main(["--output-dir", str(output), "--verify", "--require-timeline"])
            self.assertEqual(code_present, 0)

            publish(
                output,
                self.sessions(),
                grid=self.valid_grid(),
                connections=self.connections(),
                name_guess=self.name_guess(),
                word_search=self.word_search(),
                timeline=self.timeline(),
            )
            code_all = main(
                [
                    "--output-dir",
                    str(output),
                    "--verify",
                    "--require-grid",
                    "--require-connections",
                    "--require-name-guess",
                    "--require-word-search",
                    "--require-timeline",
                ]
            )
            self.assertEqual(code_all, 0)

    def test_generated_code_groups_payload_is_valid(self):
        payload = self.code_groups()
        validate_code_groups_puzzle(payload)
        self.assertEqual(payload["mode"], "pilot")
        self.assertEqual(payload["reference_date"], "2026-10-12")
        # A different seed produces a different identity from the same catalog.
        self.assertNotEqual(self.code_groups("another-seed")["puzzle_id"], payload["puzzle_id"])

    def test_verify_validates_existing_code_groups_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), code_groups=self.code_groups())
            verify(output)
            verify(output, require_code_groups=True)

    def test_verify_detects_corrupted_or_invalid_code_groups_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), code_groups=self.code_groups())
            (output / CODE_GROUPS_DAILY_FILENAME).write_text("{corrupt json", encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "cannot read code-groups artifact"):
                verify(output)

            # Reordering the secret changes the content identity the pilot
            # contract hashes, so validation must reject it.
            (output / CODE_GROUPS_DAILY_FILENAME).write_text(
                json.dumps({**self.code_groups(), "secret": list(reversed(self.code_groups()["secret"]))}),
                encoding="utf-8",
            )
            with self.assertRaises(ValueError):
                verify(output)

    def test_verify_require_code_groups_fails_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            with self.assertRaisesRegex(ValueError, "missing required code-groups artifact"):
                verify(output, require_code_groups=True)

    def test_verify_require_code_groups_false_passes_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            verify(output, require_code_groups=False)
            verify(output)

    def test_publish_with_code_groups(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), code_groups=self.code_groups())
            puzzle_path = output / CODE_GROUPS_DAILY_FILENAME
            self.assertTrue(puzzle_path.is_file())
            self.assertEqual(puzzle_path.read_bytes()[-1:], b"\n")
            payload = json.loads(puzzle_path.read_text(encoding="utf-8"))
            validate_code_groups_puzzle(payload)
            verify(output, require_code_groups=True)

    def test_publish_with_invalid_code_groups_fails_before_creating_file(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            invalid_puzzle = {"schema_version": "invalid"}
            with self.assertRaises(ValueError):
                publish(output, self.sessions(), code_groups=invalid_puzzle)
            self.assertFalse((output / CODE_GROUPS_DAILY_FILENAME).exists())

    def test_cli_require_code_groups_without_verify_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            code = main(["--output-dir", str(output), "--require-code-groups"])
            self.assertEqual(code, 1)

    def test_cli_verify_with_require_code_groups(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            code_missing = main(["--output-dir", str(output), "--verify", "--require-code-groups"])
            self.assertEqual(code_missing, 1)

            publish(output, self.sessions(), code_groups=self.code_groups())
            code_present = main(["--output-dir", str(output), "--verify", "--require-code-groups"])
            self.assertEqual(code_present, 0)

    def test_verify_validates_existing_strands_artifact(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), strands=self.strands())
            verify(output)
            verify(output, require_strands=True)

    def test_verify_require_strands_fails_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            with self.assertRaisesRegex(ValueError, "missing required strands artifact"):
                verify(output, require_strands=True)

    def test_verify_require_strands_false_passes_when_missing(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            verify(output, require_strands=False)
            verify(output)

    def test_publish_with_strands(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions(), strands=self.strands())
            puzzle_path = output / STRANDS_DAILY_FILENAME
            self.assertTrue(puzzle_path.is_file())
            self.assertEqual(puzzle_path.read_bytes()[-1:], b"\n")
            payload = json.loads(puzzle_path.read_text(encoding="utf-8"))
            validate_strands_puzzle(payload)
            verify(output, require_strands=True)

    def test_publish_with_invalid_strands_fails_before_creating_file(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            invalid_puzzle = {"schema_version": "invalid"}
            with self.assertRaises(ValueError):
                publish(output, self.sessions(), strands=invalid_puzzle)
            self.assertFalse((output / STRANDS_DAILY_FILENAME).exists())

    def test_cli_require_strands_without_verify_fails(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            code = main(["--output-dir", str(output), "--require-strands"])
            self.assertEqual(code, 1)

    def test_cli_verify_with_require_strands(self):
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory)
            publish(output, self.sessions())
            code_missing = main(["--output-dir", str(output), "--verify", "--require-strands"])
            self.assertEqual(code_missing, 1)

            publish(output, self.sessions(), strands=self.strands())
            code_present = main(["--output-dir", str(output), "--verify", "--require-strands"])
            self.assertEqual(code_present, 0)


class ReadValidatedJsonTests(unittest.TestCase):
    """Unit tests for the shared artifact JSON reader."""

    def test_missing_file_raises_value_error_with_path_and_label(self):
        missing = Path("/tmp/kpop-quiz-missing-artifact-does-not-exist.json")
        with self.assertRaisesRegex(
            ValueError,
            rf"cannot read sample artifact {missing}:",
        ) as ctx:
            web_publish._read_validated_json(missing, lambda _: None, what="sample")
        self.assertIsInstance(ctx.exception.__cause__, OSError)

    def test_invalid_json_raises_value_error(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "broken.json"
            path.write_text("{not json", encoding="utf-8")
            with self.assertRaisesRegex(
                ValueError,
                rf"cannot read grid artifact {path}:",
            ) as ctx:
                web_publish._read_validated_json(path, lambda _: None, what="grid")
            self.assertIsInstance(ctx.exception.__cause__, json.JSONDecodeError)

    def test_validate_failure_propagates_unchanged(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "payload.json"
            path.write_text('{"ok": true}', encoding="utf-8")

            def refuse(payload: dict) -> None:
                raise ValueError("schema refused")

            with self.assertRaisesRegex(ValueError, r"^schema refused$") as ctx:
                web_publish._read_validated_json(path, refuse, what="grid")
            self.assertIsNone(ctx.exception.__cause__)

    def test_success_returns_validated_dict(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "payload.json"
            path.write_text('{"answer": 42}', encoding="utf-8")
            seen: list[dict] = []

            def accept(payload: dict) -> None:
                seen.append(payload)

            result = web_publish._read_validated_json(path, accept, what="grid")
            self.assertEqual(result, {"answer": 42})
            self.assertEqual(seen, [{"answer": 42}])
