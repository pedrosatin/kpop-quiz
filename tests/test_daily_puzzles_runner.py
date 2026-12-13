"""Unit tests for the unified daily puzzles runner and CLI."""

from __future__ import annotations

import io
import json
import os
import shutil
import sqlite3
import string
import tempfile
import unittest
from contextlib import redirect_stderr, redirect_stdout
from datetime import date
from pathlib import Path
from unittest.mock import patch

from kpop_scraping import daily_puzzles_cli
from kpop_scraping.board_swap_gate import check_board_swaps
from kpop_scraping.code_groups_cli import validate as validate_code_groups_puzzle
from kpop_scraping.connections_schema import validate_connections_puzzle
from kpop_scraping.evidence import EVIDENCE_RULES_VERSION
from kpop_scraping.connections_generator import (
    AmbiguousPartitionError,
    validate_connections_partition_unique,
)
from kpop_scraping.crossword_publication import (
    confirmed_record as confirmed_crossword_record,
    context_for as crossword_context_for,
    omission_record as crossword_omission_record,
    read_record as read_crossword_record,
    verify_history as verify_crossword_history,
    write_record as write_crossword_record,
)
from kpop_scraping.daily_set import read_daily_set
from kpop_scraping.daily_puzzles_runner import (
    archive_connections_day,
    evidence_rules_versions,
    MISSING_CROSSWORD_HISTORY,
    NEXT_DIRNAME,
    generate_daily_puzzles,
    keep_or_promote_day,
    get_reference_date,
    publish_daily_puzzles,
    run_daily_puzzles,
    sync_dated_archive_board,
)
from kpop_scraping.grid_generator import generate_daily_grid, grid_incompatibility
from kpop_scraping.grid_schema import validate_intersection_grid
from kpop_scraping.name_guess_schema import validate_name_guess_puzzle
from kpop_scraping.quiz_schema import validate_session
from kpop_scraping.strands_generator import StrandsGenerationError
from kpop_scraping.strands_schema import validate_strands_puzzle
from kpop_scraping.timeline_schema import compute_timeline_puzzle_id, validate_timeline_puzzle
from kpop_scraping.web_publish import DAILY_GAME_FILES, STRANDS_DAILY_FILENAME, verify_artifacts
from kpop_scraping.web_publish import main as web_publish_main
from kpop_scraping.word_search_schema import validate_word_search_puzzle
from tests.daily_fixtures import published_set, reuse_quiz, strands_puzzle_for
from tests.test_board_swap_gate import commit_data, init_repo


def person_wikidata_id(group_num: int, member_index: int) -> str:
    """Q-shaped fixture ID for a person. Groups occupy Q101–Q120."""
    return f"Q{1000 + group_num * 10 + member_index}"


def build_test_database(db_path: Path) -> sqlite3.Connection:
    """Create a populated SQLite database that satisfies all 7 games."""
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.executescript(
        """
        CREATE TABLE entities (
            id INTEGER PRIMARY KEY,
            wikidata_id TEXT NOT NULL UNIQUE,
            entity_type TEXT NOT NULL,
            canonical_name TEXT NOT NULL
        );
        CREATE TABLE entity_aliases (
            entity_id INTEGER,
            language TEXT,
            name TEXT,
            alias_type TEXT
        );
        CREATE TABLE facts (
            id INTEGER PRIMARY KEY,
            statement_id TEXT NOT NULL UNIQUE,
            subject_entity_id INTEGER NOT NULL,
            predicate TEXT NOT NULL,
            property_id TEXT,
            rank TEXT,
            value_wikidata_id TEXT,
            value_entity_id INTEGER,
            value_time TEXT,
            value_precision INTEGER,
            valid_from TEXT,
            valid_from_precision INTEGER,
            valid_to TEXT,
            valid_to_precision INTEGER,
            qualifiers_json TEXT,
            references_json TEXT,
            status TEXT NOT NULL,
            status_reason TEXT,
            quality_flags_json TEXT,
            extractor_version TEXT
        );
        CREATE TABLE wikidata_entity_snapshots (
            id INTEGER PRIMARY KEY,
            wikidata_id TEXT,
            external_revision_id INTEGER
        );
        CREATE TABLE source_pages (
            id INTEGER PRIMARY KEY,
            provider TEXT,
            language TEXT,
            external_page_id INTEGER,
            wikidata_id TEXT,
            title TEXT
        );
        CREATE TABLE catalog_entries (
            source_page_id INTEGER,
            analyzed_wikidata_id TEXT,
            state TEXT,
            type_check_id INTEGER
        );
        CREATE TABLE wikidata_type_checks (
            id INTEGER PRIMARY KEY,
            wikidata_id TEXT,
            external_revision_id INTEGER,
            instance_of_json TEXT
        );
        CREATE TABLE source_revisions (
            id INTEGER PRIMARY KEY,
            source_page_id INTEGER,
            external_revision_id INTEGER
        );
        CREATE TABLE fact_evidence (
            fact_id INTEGER,
            evidence_type TEXT,
            source_key TEXT,
            locator TEXT,
            reference_hash TEXT,
            snippet TEXT,
            wikidata_snapshot_id INTEGER,
            source_revision_id INTEGER
        );
        """
    )
    conn.execute("INSERT INTO wikidata_entity_snapshots VALUES (1, 'QSOURCE', 1001)")

    labels = [
        ("Q483238", "organization", "JYP Entertainment"),
        ("Q483957", "organization", "SM Entertainment"),
        ("Q483471", "organization", "YG Entertainment"),
        ("Q106399432", "organization", "HYBE"),
    ]
    entity_ids: dict[str, int] = {}
    for qid, etype, cname in labels:
        cur = conn.execute(
            "INSERT INTO entities(wikidata_id, entity_type, canonical_name) VALUES (?, ?, ?)",
            (qid, etype, cname),
        )
        entity_ids[qid] = cur.lastrowid
        conn.execute(
            "INSERT INTO entity_aliases VALUES (?, 'en', ?, 'label')",
            (cur.lastrowid, cname),
        )
        conn.execute(
            "INSERT INTO entity_aliases VALUES (?, 'pt', ?, 'label')",
            (cur.lastrowid, cname),
        )

    group_labels: dict[int, str] = {
        101: "Q483238", 102: "Q483238", 103: "Q483238", 104: "Q483238", 105: "Q483238",
        106: "Q483957", 107: "Q483957", 108: "Q483957", 109: "Q483957", 110: "Q483957",
        111: "Q483471", 112: "Q483471", 113: "Q483471", 114: "Q483471", 115: "Q483471",
        116: "Q106399432", 117: "Q106399432", 118: "Q106399432", 119: "Q106399432", 120: "Q106399432",
    }
    years: dict[int, int] = {
        101: 2004, 102: 2012, 103: 2015, 104: 2021, 105: 2023,
        106: 2007, 107: 2014, 108: 2016, 109: 2022, 110: 2024,
        111: 2006, 112: 2013, 113: 2017, 114: 2020, 115: 2023,
        116: 2009, 117: 2015, 118: 2018, 119: 2021, 120: 2024,
    }
    member_counts: dict[int, int] = {
        101: 4, 102: 5, 103: 7, 104: 9, 105: 6,
        106: 4, 107: 5, 108: 7, 109: 9, 110: 6,
        111: 4, 112: 5, 113: 7, 114: 9, 115: 6,
        116: 4, 117: 5, 118: 7, 119: 9, 120: 6,
    }
    letters = string.ascii_uppercase
    for idx, num in enumerate(range(101, 121)):
        qid = f"Q{num}"
        cname = f"Group{letters[idx]}"
        cur = conn.execute(
            "INSERT INTO entities(wikidata_id, entity_type, canonical_name) VALUES (?, 'group', ?)",
            (qid, cname),
        )
        entity_ids[qid] = cur.lastrowid
        conn.execute(
            "INSERT INTO entity_aliases VALUES (?, 'en', ?, 'label')",
            (cur.lastrowid, cname),
        )
        conn.execute(
            "INSERT INTO entity_aliases VALUES (?, 'pt', ?, 'label')",
            (cur.lastrowid, cname),
        )

        # Group code pilot catalog: every group is an accepted entry with a
        # compatible P31 classification, so the pilot can draw its 6 symbols.
        conn.execute(
            "INSERT INTO source_pages(id, wikidata_id, title) VALUES (?, ?, ?)",
            (num - 100, qid, cname),
        )
        conn.execute(
            "INSERT INTO catalog_entries VALUES (?, ?, 'accepted', ?)",
            (num - 100, qid, num),
        )
        conn.execute(
            "INSERT INTO wikidata_type_checks VALUES (?, ?, ?, '[\"Q215380\"]')",
            (num, qid, num),
        )

        lbl_qid = group_labels[num]
        cur_f = conn.execute(
            """
            INSERT INTO facts(
                statement_id, subject_entity_id, predicate, property_id, rank,
                value_wikidata_id, value_entity_id, status, quality_flags_json
            ) VALUES (?, ?, 'record_label', 'P264', 'normal', ?, ?, 'accepted', '[]')
            """,
            (f"stmt-lbl-{num}", cur.lastrowid, lbl_qid, entity_ids[lbl_qid]),
        )
        conn.execute(
            """
            INSERT INTO fact_evidence(
                fact_id, evidence_type, source_key, locator, reference_hash,
                wikidata_snapshot_id
            ) VALUES (?, 'wikidata_reference', 'domain:example.com', 'claims/P264/ref', 'ref1', 1)
            """,
            (cur_f.lastrowid,),
        )

        cur_y = conn.execute(
            """
            INSERT INTO facts(
                statement_id, subject_entity_id, predicate, property_id, rank,
                value_time, value_precision, status, quality_flags_json
            ) VALUES (?, ?, 'formed_on', 'P571', 'normal', ?, 9, 'accepted', '[]')
            """,
            (f"stmt-year-{num}", cur.lastrowid, f"{years[num]:04d}"),
        )
        conn.execute(
            """
            INSERT INTO fact_evidence(
                fact_id, evidence_type, source_key, locator, reference_hash,
                wikidata_snapshot_id
            ) VALUES (?, 'wikidata_reference', 'domain:example.com', 'claims/P571/ref', 'ref1', 1)
            """,
            (cur_y.lastrowid,),
        )

        # Grid counts require a complete current roster in one cited revision.
        member_names = [f"Member {letters[idx]} {m}" for m in range(member_counts[num])]
        roster = f"The group consists of {len(member_names)} members: {', '.join(member_names)}."
        conn.execute(
            "UPDATE source_pages SET provider='wikipedia', language='en', external_page_id=? WHERE id=?",
            (num, num - 100),
        )
        conn.execute("INSERT INTO source_revisions VALUES (?, ?, ?)", (num, num - 100, 10000 + num))
        for m in range(member_counts[num]):
            mqid = person_wikidata_id(num, m)
            mcname = f"Member {letters[idx]} {m}"
            cur_m = conn.execute(
                "INSERT INTO entities(wikidata_id, entity_type, canonical_name) VALUES (?, 'person', ?)",
                (mqid, mcname),
            )
            conn.execute(
                "INSERT INTO entity_aliases VALUES (?, 'en', ?, 'label')",
                (cur_m.lastrowid, mcname),
            )
            conn.execute(
                "INSERT INTO entity_aliases VALUES (?, 'pt', ?, 'label')",
                (cur_m.lastrowid, mcname),
            )
            cur_mf = conn.execute(
                """
                INSERT INTO facts(
                    statement_id, subject_entity_id, predicate, property_id, rank,
                    value_wikidata_id, value_entity_id, status, quality_flags_json
                ) VALUES (?, ?, 'has_member', 'P527', 'normal', ?, ?, 'accepted', '[]')
                """,
                (f"stmt-mem-{num}-{m}", cur.lastrowid, mqid, cur_m.lastrowid),
            )
            conn.execute(
                """
                INSERT INTO fact_evidence(
                    fact_id, evidence_type, source_key, locator, reference_hash,
                    wikidata_snapshot_id
                ) VALUES (?, 'wikidata_reference', 'domain:example.com', 'claims/P527/ref', 'ref1', 1)
                """,
                (cur_mf.lastrowid,),
            )
            conn.execute(
                """
                INSERT INTO fact_evidence(fact_id, evidence_type, source_key, locator,
                                          source_revision_id, snippet)
                VALUES (?, 'wikipedia_revision', 'wikipedia:en', ?, ?, ?)
                """,
                (cur_mf.lastrowid, f"wikipedia:en:pageid={num}:revid={10000 + num}#extract[0:{len(roster)}]", num, roster),
            )

    for i in range(1, 10):
        qid = f"QR{i}"
        cname = f"Release {i}"
        cur = conn.execute(
            "INSERT INTO entities(wikidata_id, entity_type, canonical_name) VALUES (?, 'album', ?)",
            (qid, cname),
        )
        rel_id = cur.lastrowid
        conn.execute(
            "INSERT INTO entity_aliases VALUES (?, 'en', ?, 'label')",
            (rel_id, cname),
        )
        conn.execute(
            "INSERT INTO entity_aliases VALUES (?, 'pt', ?, 'label')",
            (rel_id, cname),
        )
        group_qid = f"Q{100 + i}"
        group_cur = conn.execute(
            "SELECT id FROM entities WHERE wikidata_id = ?", (group_qid,)
        ).fetchone()
        cur_f = conn.execute(
            """
            INSERT INTO facts(
                statement_id, subject_entity_id, predicate, property_id, rank,
                value_wikidata_id, value_entity_id, status, quality_flags_json
            ) VALUES (?, ?, 'performed_by', 'P175', 'normal', ?, ?, 'accepted', '[]')
            """,
            (f"rel-perf-{i}", rel_id, group_qid, group_cur["id"]),
        )
        conn.execute(
            """
            INSERT INTO fact_evidence(
                fact_id, evidence_type, source_key, locator, reference_hash,
                wikidata_snapshot_id
            ) VALUES (?, 'wikidata_reference', 'domain:example.com', 'claims/P175/ref', 'ref1', 1)
            """,
            (cur_f.lastrowid,),
        )
        cur_y = conn.execute(
            """
            INSERT INTO facts(
                statement_id, subject_entity_id, predicate, property_id, rank,
                value_time, value_precision, status, quality_flags_json
            ) VALUES (?, ?, 'released_on', 'P577', 'normal', ?, 11, 'accepted', '[]')
            """,
            (f"rel-year-{i}", rel_id, f"201{i}-05-0{i}"),
        )
        conn.execute(
            """
            INSERT INTO fact_evidence(
                fact_id, evidence_type, source_key, locator, reference_hash,
                wikidata_snapshot_id
            ) VALUES (?, 'wikidata_reference', 'domain:example.com', 'claims/P577/ref', 'ref1', 1)
            """,
            (cur_y.lastrowid,),
        )

    birth_dates = {
        person_wikidata_id(101, 0): "1992-03-14",
        person_wikidata_id(103, 1): "1995-07-02",
        person_wikidata_id(106, 2): "1999-11-23",
        person_wikidata_id(111, 0): "2002-01-30",
        person_wikidata_id(116, 3): "2005-09-08",
        person_wikidata_id(118, 1): "2008-04-17",
    }
    for mqid, born in birth_dates.items():
        person_cur = conn.execute(
            "SELECT id FROM entities WHERE wikidata_id = ?", (mqid,)
        ).fetchone()
        cur_b = conn.execute(
            """
            INSERT INTO facts(
                statement_id, subject_entity_id, predicate, property_id, rank,
                value_time, value_precision, status, quality_flags_json
            ) VALUES (?, ?, 'born_on', 'P569', 'normal', ?, 11, 'accepted', '[]')
            """,
            (f"stmt-born-{mqid}", person_cur["id"], born),
        )
        conn.execute(
            """
            INSERT INTO fact_evidence(
                fact_id, evidence_type, source_key, locator, reference_hash,
                wikidata_snapshot_id
            ) VALUES (?, 'wikidata_reference', 'domain:example.com', 'claims/P569/ref', 'ref1', 1)
            """,
            (cur_b.lastrowid,),
        )

    conn.commit()
    return conn


def _seed_omitted_crossword_eve(directory: Path) -> None:
    write_crossword_record(directory, crossword_omission_record("2026-09-17", "fixture"))


class DailyPuzzlesRunnerTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.temp_path = Path(self.temp_dir.name)
        self.db_path = self.temp_path / "kpop.db"
        conn = build_test_database(self.db_path)
        conn.close()
        # Fixture DB has no 9x9 Strands roster; stub success for the daily set.
        reuse_quiz(self)

    def tearDown(self):
        self.temp_dir.cleanup()

    def published(self, output_dir, *runs):
        """Copy the set ``runs`` publish into ``output_dir`` (see tests.daily_fixtures).

        The runs of the test itself reuse the quiz, so only the game under
        test fails or changes. Returns the results of ``runs``.
        """
        return published_set(output_dir, self.db_path, *runs)

    def test_get_reference_date(self):
        # Default (None) returns ISO date format YYYY-MM-DD
        default_date = get_reference_date()
        self.assertRegex(default_date, r"^\d{4}-\d{2}-\d{2}$")

        # String input
        self.assertEqual(get_reference_date("2026-09-18"), "2026-09-18")

        # Date object input
        self.assertEqual(get_reference_date(date(2026, 9, 18)), "2026-09-18")

        # Invalid string raises ValueError
        with self.assertRaises(ValueError):
            get_reference_date("2026-9-18")
        with self.assertRaises(ValueError):
            get_reference_date("not-a-date")

    def test_full_generation_publishes_every_daily_board(self):
        output_dir = self.temp_path / "public_data"
        result = run_daily_puzzles(
            database=self.db_path,
            output_dir=output_dir,
            reference_date="2026-09-18",
            dry_run=False,
        )

        self.assertFalse(result["dry_run"])
        self.assertEqual(result["reference_date"], "2026-09-18")

        # Required daily puzzle files
        required_files = [
            "manifest-v2.json",
            "grid.daily.json",
            "connections.daily.json",
            "name-guess.daily.json",
            "word-search.daily.json",
            "timeline.daily.json",
            "code-groups.daily.json",
            "strands.daily.json",
            "session.pt-BR.json",
            "session.en.json",
        ]
        for fname in required_files:
            file_path = output_dir / fname
            self.assertTrue(file_path.is_file(), f"Expected file {fname} to exist")

        grid_payload = json.loads((output_dir / "grid.daily.json").read_text(encoding="utf-8"))
        validate_intersection_grid(grid_payload)
        self.assertEqual(grid_payload["reference_date"], "2026-09-18")

        conn_payload = json.loads((output_dir / "connections.daily.json").read_text(encoding="utf-8"))
        validate_connections_puzzle(conn_payload)
        self.assertEqual(conn_payload["reference_date"], "2026-09-18")

        guess_payload = json.loads((output_dir / "name-guess.daily.json").read_text(encoding="utf-8"))
        validate_name_guess_puzzle(guess_payload)
        self.assertEqual(guess_payload["reference_date"], "2026-09-18")

        ws_payload = json.loads((output_dir / "word-search.daily.json").read_text(encoding="utf-8"))
        validate_word_search_puzzle(ws_payload)
        self.assertEqual(ws_payload["reference_date"], "2026-09-18")

        timeline_payload = json.loads((output_dir / "timeline.daily.json").read_text(encoding="utf-8"))
        validate_timeline_puzzle(timeline_payload)
        self.assertEqual(timeline_payload["reference_date"], "2026-09-18")
        self.assertEqual(result["timeline_id"], timeline_payload["puzzle_id"])

        code_groups_payload = json.loads(
            (output_dir / "code-groups.daily.json").read_text(encoding="utf-8")
        )
        validate_code_groups_puzzle(code_groups_payload)
        self.assertEqual(code_groups_payload["reference_date"], "2026-09-18")
        self.assertEqual(result["code_groups_id"], code_groups_payload["puzzle_id"])
        self.assertIsNone(result["code_groups_skipped"])
        self.assertIn("code-groups.daily.json", result["published_files"])

        strands_payload = json.loads((output_dir / STRANDS_DAILY_FILENAME).read_text(encoding="utf-8"))
        validate_strands_puzzle(strands_payload)
        self.assertEqual(strands_payload["reference_date"], "2026-09-18")
        self.assertEqual(result["strands_id"], strands_payload["puzzle_id"])
        self.assertIsNone(result["strands_skipped"])
        self.assertIn(STRANDS_DAILY_FILENAME, result["published_files"])

        pt_session = json.loads((output_dir / "session.pt-BR.json").read_text(encoding="utf-8"))
        validate_session(pt_session)
        self.assertEqual(pt_session["config"]["language"], "pt-BR")

        en_session = json.loads((output_dir / "session.en.json").read_text(encoding="utf-8"))
        validate_session(en_session)
        self.assertEqual(en_session["config"]["language"], "en")

        # Complete verify_artifacts call passes
        verify_artifacts(
            output_dir,
            require_grid=True,
            require_connections=True,
            require_name_guess=True,
            require_word_search=True,
            require_timeline=True,
            require_code_groups=True,
            require_strands=True,
        )

    def test_dry_run_does_not_modify_output_dir(self):
        output_dir = self.temp_path / "empty_output"
        sentinel_file = output_dir / "keep_me.txt"
        output_dir.mkdir(parents=True, exist_ok=True)
        sentinel_file.write_text("untouched")

        result = run_daily_puzzles(
            database=self.db_path,
            output_dir=output_dir,
            reference_date="2026-09-18",
            dry_run=True,
        )

        self.assertTrue(result["dry_run"])
        # Production directory must not have puzzle files
        self.assertFalse((output_dir / "grid.daily.json").exists())
        self.assertFalse((output_dir / "connections.daily.json").exists())
        self.assertFalse((output_dir / "name-guess.daily.json").exists())
        self.assertFalse((output_dir / "word-search.daily.json").exists())
        self.assertFalse((output_dir / "timeline.daily.json").exists())
        self.assertFalse((output_dir / "code-groups.daily.json").exists())
        self.assertFalse((output_dir / STRANDS_DAILY_FILENAME).exists())
        self.assertFalse((output_dir / "manifest-v2.json").exists())
        # Sentinel file remains intact
        self.assertEqual(sentinel_file.read_text(), "untouched")

    def test_custom_dates_and_deterministic_seeds(self):
        out_dir_1 = self.temp_path / "run_1"
        out_dir_2 = self.temp_path / "run_2"
        out_dir_diff_date = self.temp_path / "run_diff_date"

        res_1 = run_daily_puzzles(self.db_path, out_dir_1, reference_date="2026-09-18")
        res_2 = run_daily_puzzles(self.db_path, out_dir_2, reference_date="2026-09-18")
        res_diff = run_daily_puzzles(self.db_path, out_dir_diff_date, reference_date="2026-09-19")

        # Determinism for same date
        self.assertEqual(res_1["grid_id"], res_2["grid_id"])
        self.assertEqual(res_1["connections_id"], res_2["connections_id"])
        self.assertEqual(res_1["name_guess_id"], res_2["name_guess_id"])
        self.assertEqual(res_1["word_search_id"], res_2["word_search_id"])
        self.assertEqual(res_1["timeline_id"], res_2["timeline_id"])
        self.assertEqual(res_1["code_groups_id"], res_2["code_groups_id"])

        # Identical files for same date
        for filename in (
            "grid.daily.json",
            "connections.daily.json",
            "name-guess.daily.json",
            "word-search.daily.json",
            "timeline.daily.json",
            "code-groups.daily.json",
        ):
            content_1 = (out_dir_1 / filename).read_bytes()
            content_2 = (out_dir_2 / filename).read_bytes()
            self.assertEqual(content_1, content_2, f"Expected {filename} to be byte-identical")

        # Different date produces different reference_date
        self.assertEqual(res_diff["reference_date"], "2026-09-19")

    def test_verify_mode(self):
        output_dir = self.temp_path / "verify_target"
        self.published(output_dir, dict(reference_date="2026-09-18"))

        # verify_only succeeds on valid directory
        verify_res = run_daily_puzzles(output_dir=output_dir, verify_only=True)
        self.assertEqual(verify_res["status"], "verified")

        # Corrupting an artifact causes verify_only to raise ValueError
        grid_file = output_dir / "grid.daily.json"
        grid_data = json.loads(grid_file.read_text(encoding="utf-8"))
        grid_data["dimensions"]["rows"] = 99  # Invalid schema
        grid_file.write_text(json.dumps(grid_data), encoding="utf-8")

        with self.assertRaises(ValueError):
            run_daily_puzzles(output_dir=output_dir, verify_only=True)

    def test_missing_database_raises_error(self):
        non_existent_db = self.temp_path / "does_not_exist.db"
        with self.assertRaises(FileNotFoundError):
            run_daily_puzzles(database=non_existent_db, output_dir=self.temp_path / "out")

    def test_grid_generation_failure_keeps_previous_artifact(self):
        output_dir = self.temp_path / "public_data"
        [first] = self.published(output_dir, dict(reference_date="2026-09-18"))
        previous_grid = (output_dir / "grid.daily.json").read_bytes()
        self.assertTrue(previous_grid)

        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_daily_grid",
            side_effect=ValueError("Unable to generate a solvable 3x3 intersection grid"),
        ):
            result = run_daily_puzzles(
                database=self.db_path,
                output_dir=output_dir,
                reference_date="2026-09-19",
            )

        self.assertEqual((output_dir / "grid.daily.json").read_bytes(), previous_grid)
        self.assertEqual(result["grid_id"], first["grid_id"])
        self.assertIsNone(first["grid_reused"])
        self.assertEqual(result["grid_reused"]["reference_date"], "2026-09-18")
        self.assertIn("3x3", result["grid_reused"]["error"])
        self.assertIsNone(result["grid_skipped"])
        connections = json.loads((output_dir / "connections.daily.json").read_text(encoding="utf-8"))
        self.assertEqual(connections["reference_date"], "2026-09-19")

    def test_fallback_reuses_a_grid_with_the_debut_wording_unchanged(self):
        """Labels are display text: reuse neither rewrites them nor rejects the grid."""
        output_dir = self.temp_path / "legacy_wording"
        # The fixture draws a decade axis on 2026-09-19.
        self.published(output_dir, dict(reference_date="2026-09-19"))
        grid_file = output_dir / "grid.daily.json"
        grid = json.loads(grid_file.read_text(encoding="utf-8"))
        decades = [
            criterion
            for axis in ("row_criteria", "col_criteria")
            for criterion in grid[axis]
            if criterion["category"] == "formed_on"
        ]
        self.assertTrue(decades, "the fixture grid must have a decade axis")
        for criterion in decades:
            decade = criterion["id"].removeprefix("formed_").removesuffix("s")
            criterion["label"] = {"pt-BR": f"Estreou nos anos {decade}", "en": f"Debuted in the {decade}s"}
        grid_file.write_text(json.dumps(grid), encoding="utf-8")
        legacy_bytes = grid_file.read_bytes()
        (output_dir / f"grid.{grid['reference_date']}.json").write_bytes(legacy_bytes)
        connection = sqlite3.connect(self.db_path)
        try:
            self.assertIsNone(grid_incompatibility(connection, grid))
        finally:
            connection.close()

        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_daily_grid",
            side_effect=ValueError("Unable to generate a solvable 3x3 intersection grid"),
        ):
            result = run_daily_puzzles(
                database=self.db_path, output_dir=output_dir, reference_date="2026-09-20"
            )

        self.assertEqual(result["grid_reused"]["reference_date"], "2026-09-19")
        self.assertIsNone(result["grid_skipped"])
        self.assertEqual(result["grid_id"], grid["grid_id"])
        self.assertEqual(grid_file.read_bytes(), legacy_bytes)

    def test_grid_generation_failure_with_invalid_previous_publishes_without_grid(self):
        output_dir = self.temp_path / "invalid_previous_grid"
        self.published(output_dir, dict(reference_date="2026-09-18"))

        # Mirror the 2026-09-27 incident: the stored grid predates the
        # axis-orthogonality rule, so the has_member criterion is copied
        # onto the other axis and the current validation rejects it.
        stale_grid = output_dir / "grid.daily.json"
        stale_payload = json.loads(stale_grid.read_text(encoding="utf-8"))
        member_criterion = next(
            criterion
            for axis in ("row_criteria", "col_criteria")
            for criterion in stale_payload[axis]
            if criterion["category"] == "has_member"
        )
        other_axis = (
            "col_criteria"
            if member_criterion in stale_payload["row_criteria"]
            else "row_criteria"
        )
        stale_payload[other_axis][0] = dict(member_criterion)
        stale_grid.write_text(json.dumps(stale_payload), encoding="utf-8")

        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_daily_grid",
            side_effect=ValueError("Unable to generate a solvable 3x3 intersection grid"),
        ):
            result = run_daily_puzzles(
                database=self.db_path,
                output_dir=output_dir,
                reference_date="2026-09-19",
            )

        self.assertFalse((output_dir / "grid.daily.json").exists())
        self.assertIsNone(result["grid_id"])
        self.assertIsNone(result["grid_reused"])
        self.assertIn("3x3", result["grid_skipped"]["error"])
        self.assertIn("must not share categories", result["grid_skipped"]["previous_invalid"])
        self.assertIn("has_member", result["grid_skipped"]["previous_invalid"])
        self.assertNotIn("grid.daily.json", result["published_files"])
        connections = json.loads((output_dir / "connections.daily.json").read_text(encoding="utf-8"))
        validate_connections_puzzle(connections)
        self.assertEqual(connections["reference_date"], "2026-09-19")
        timeline = json.loads((output_dir / "timeline.daily.json").read_text(encoding="utf-8"))
        validate_timeline_puzzle(timeline)
        verify_artifacts(output_dir, require_grid=False)

    def test_code_groups_generation_failure_publishes_the_other_games(self):
        # Partial publish policy: the group code pilot never blocks the
        # daily batch. The day goes out without code-groups.daily.json and
        # the result records the absence, while the other boards still
        # carry the new reference date.
        output_dir = self.temp_path / "code_groups_failure"
        [first] = self.published(output_dir, dict(reference_date="2026-09-18"))
        self.assertTrue(first["code_groups_id"])

        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_code_groups_puzzle",
            side_effect=ValueError("insufficient accepted group coverage: 3 / 6"),
        ):
            result = run_daily_puzzles(
                database=self.db_path, output_dir=output_dir, reference_date="2026-09-19"
            )

        self.assertFalse((output_dir / "code-groups.daily.json").exists())
        self.assertNotIn("code-groups.daily.json", result["published_files"])
        self.assertIsNone(result["code_groups_id"])
        self.assertEqual(
            result["code_groups_skipped"]["error"],
            "insufficient accepted group coverage: 3 / 6",
        )
        connections = json.loads((output_dir / "connections.daily.json").read_text(encoding="utf-8"))
        validate_connections_puzzle(connections)
        self.assertEqual(connections["reference_date"], "2026-09-19")
        timeline = json.loads((output_dir / "timeline.daily.json").read_text(encoding="utf-8"))
        validate_timeline_puzzle(timeline)
        self.assertEqual(timeline["reference_date"], "2026-09-19")
        self.assertTrue((output_dir / STRANDS_DAILY_FILENAME).is_file())

        # A present code-groups file always validates. An absent one passes
        # a caller that requires it only while daily-set.json explains it.
        verify_artifacts(output_dir, require_grid=False, require_code_groups=False)
        self.assertEqual(
            json.loads((output_dir / "daily-set.json").read_text())["omitted"],
            {"code-groups": "generation failed (ValueError)"},
        )
        verify_artifacts(output_dir, require_grid=False, require_code_groups=True)
        record = (output_dir / "daily-set.json").read_bytes()
        (output_dir / "daily-set.json").unlink()
        with self.assertRaisesRegex(ValueError, "missing required code-groups artifact"):
            verify_artifacts(output_dir, require_grid=False, require_code_groups=True)
        (output_dir / "daily-set.json").write_bytes(record)

        # A kept day without the artifact records only the absence; the
        # generation error belongs to the day that first skipped it.
        kept = run_daily_puzzles(database=self.db_path, output_dir=output_dir, reference_date="2026-09-19")
        self.assertTrue(kept["already_published"])
        self.assertIsNone(kept["code_groups_id"])
        self.assertEqual(kept["code_groups_skipped"], {"published_without_code_groups": True})

    def test_strands_solver_failure_publishes_the_other_games(self):
        # Partial publish policy: a Strands solver miss omits only that board.
        output_dir = self.temp_path / "strands_failure"
        [first] = self.published(output_dir, dict(reference_date="2026-09-18"))
        self.assertTrue(first["strands_id"])

        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_strands_puzzle",
            side_effect=StrandsGenerationError("Strands solver found no unique 9x9 grid"),
        ):
            result = run_daily_puzzles(
                database=self.db_path, output_dir=output_dir, reference_date="2026-09-19"
            )

        self.assertFalse((output_dir / STRANDS_DAILY_FILENAME).exists())
        self.assertNotIn(STRANDS_DAILY_FILENAME, result["published_files"])
        self.assertIsNone(result["strands_id"])
        self.assertEqual(
            result["strands_skipped"]["error"],
            "Strands solver found no unique 9x9 grid",
        )
        connections = json.loads((output_dir / "connections.daily.json").read_text(encoding="utf-8"))
        validate_connections_puzzle(connections)
        self.assertEqual(connections["reference_date"], "2026-09-19")
        timeline = json.loads((output_dir / "timeline.daily.json").read_text(encoding="utf-8"))
        validate_timeline_puzzle(timeline)
        self.assertEqual(timeline["reference_date"], "2026-09-19")
        self.assertTrue((output_dir / "code-groups.daily.json").is_file())

        verify_artifacts(output_dir, require_grid=False, require_code_groups=False)
        self.assertEqual(
            json.loads((output_dir / "daily-set.json").read_text())["omitted"],
            {"strands": "generation failed (StrandsGenerationError)"},
        )
        verify_artifacts(output_dir, require_grid=False, require_code_groups=False, require_strands=True)
        record = (output_dir / "daily-set.json").read_bytes()
        (output_dir / "daily-set.json").unlink()
        with self.assertRaisesRegex(ValueError, "missing required strands artifact"):
            verify_artifacts(output_dir, require_grid=False, require_code_groups=False, require_strands=True)
        (output_dir / "daily-set.json").write_bytes(record)

        kept = run_daily_puzzles(database=self.db_path, output_dir=output_dir, reference_date="2026-09-19")
        self.assertTrue(kept["already_published"])
        self.assertIsNone(kept["strands_id"])
        self.assertEqual(kept["strands_skipped"], {"published_without_strands": True})

    def test_strands_artifact_is_deterministic_for_the_same_date(self):
        out_a = self.temp_path / "strands_det_a"
        out_b = self.temp_path / "strands_det_b"
        first = run_daily_puzzles(database=self.db_path, output_dir=out_a, reference_date="2026-09-18")
        second = run_daily_puzzles(database=self.db_path, output_dir=out_b, reference_date="2026-09-18")
        self.assertEqual(first["strands_id"], second["strands_id"])
        self.assertEqual(
            (out_a / STRANDS_DAILY_FILENAME).read_bytes(),
            (out_b / STRANDS_DAILY_FILENAME).read_bytes(),
        )
        other = run_daily_puzzles(
            database=self.db_path, output_dir=self.temp_path / "strands_det_other",
            reference_date="2026-09-19",
        )
        self.assertNotEqual(first["strands_id"], other["strands_id"])
        self.assertEqual(first["strands_id"], strands_puzzle_for("2026-09-18")["puzzle_id"])

    def test_cli_warns_in_github_actions_when_group_code_is_skipped(self):
        out_dir = self.temp_path / "cli_skipped_code_groups"
        self.published(out_dir, dict(reference_date="2026-09-18"))
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_code_groups_puzzle",
            side_effect=ValueError("insufficient accepted group coverage: 3 / 6"),
        ), patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}), redirect_stdout(stdout), redirect_stderr(stderr):
            code = daily_puzzles_cli.main(
                ["--database", str(self.db_path), "--output-dir", str(out_dir), "--date", "2026-09-19"]
            )
        self.assertEqual(code, 0)
        self.assertIn(
            "::warning title=Daily group code missing::Day published without the group code pilot",
            stdout.getvalue(),
        )
        self.assertIn("WARNING: Day published without the group code pilot because generation failed", stderr.getvalue())

    def test_cli_warns_in_github_actions_when_strands_is_skipped(self):
        out_dir = self.temp_path / "cli_skipped_strands"
        self.published(out_dir, dict(reference_date="2026-09-18"))
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_strands_puzzle",
            side_effect=StrandsGenerationError("Strands solver found no unique 9x9 grid"),
        ), patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}), redirect_stdout(stdout), redirect_stderr(stderr):
            code = daily_puzzles_cli.main(
                ["--database", str(self.db_path), "--output-dir", str(out_dir), "--date", "2026-09-19"]
            )
        self.assertEqual(code, 0)
        self.assertIn(
            "::warning title=Daily strands omitted::Day published without Strands because generation failed",
            stdout.getvalue(),
        )
        self.assertIn("WARNING: Day published without Strands because generation failed", stderr.getvalue())

    def test_grid_generation_failure_without_previous_publishes_without_grid(self):
        # Before the skip policy this raised ValueError and the whole day
        # went unpublished.
        output_dir = self.temp_path / "no_previous_grid"
        reuse_quiz(self)
        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_daily_grid",
            side_effect=ValueError("Unable to generate a solvable 3x3 intersection grid"),
        ):
            result = run_daily_puzzles(
                database=self.db_path,
                output_dir=output_dir,
                reference_date="2026-09-19",
            )

        self.assertFalse((output_dir / "grid.daily.json").exists())
        self.assertIsNone(result["grid_id"])
        self.assertIsNone(result["grid_reused"])
        self.assertEqual(
            result["grid_skipped"]["error"],
            "Unable to generate a solvable 3x3 intersection grid",
        )
        self.assertIsNone(result["grid_skipped"]["previous_invalid"])
        self.assertNotIn("grid.daily.json", result["published_files"])
        connections = json.loads((output_dir / "connections.daily.json").read_text(encoding="utf-8"))
        validate_connections_puzzle(connections)
        self.assertEqual(connections["reference_date"], "2026-09-19")
        verify_artifacts(output_dir, require_grid=False)

    def test_gridless_next_day_promotes_and_removes_stale_grid(self):
        output_dir = self.temp_path / "promote_without_grid"
        self.published(output_dir, dict(reference_date="2026-09-18"))

        # An invalid stored grid leaves both the day and its next/ set
        # without grid.daily.json.
        stale_grid = output_dir / "grid.daily.json"
        stale_payload = json.loads(stale_grid.read_text(encoding="utf-8"))
        stale_payload["dimensions"]["rows"] = 99
        stale_grid.write_text(json.dumps(stale_payload), encoding="utf-8")

        real_generate_grid = generate_daily_grid

        def failing_after_2026_09_18(connection, reference_date=None, **kwargs):
            if reference_date is not None and reference_date > date(2026, 9, 18):
                raise ValueError("Unable to generate a solvable 3x3 intersection grid")
            return real_generate_grid(connection, reference_date=reference_date, **kwargs)

        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_daily_grid",
            side_effect=failing_after_2026_09_18,
        ):
            ahead = run_daily_puzzles(
                database=self.db_path,
                output_dir=output_dir,
                reference_date="2026-09-19",
                ahead=True,
            )

        self.assertTrue(ahead["grid_skipped"]["previous_invalid"])
        self.assertFalse((output_dir / "grid.daily.json").exists())
        self.assertIsNone(ahead["next"]["grid_skipped"]["previous_invalid"])
        self.assertFalse((output_dir / "next" / "grid.daily.json").exists())

        # A grid left in the main directory by an earlier day must not
        # survive the promotion of the gridless set.
        (output_dir / "grid.daily.json").write_text(json.dumps(stale_payload), encoding="utf-8")

        promoted = run_daily_puzzles(
            database=self.db_path, output_dir=output_dir, reference_date="2026-09-20"
        )
        self.assertTrue(promoted["promoted_from_next"])
        self.assertIsNone(promoted["grid_id"])
        self.assertTrue(promoted["grid_skipped"]["published_without_grid"])
        self.assertFalse((output_dir / "grid.daily.json").exists())
        connections = json.loads((output_dir / "connections.daily.json").read_text(encoding="utf-8"))
        validate_connections_puzzle(connections)
        self.assertEqual(connections["reference_date"], "2026-09-20")
        verify_artifacts(output_dir, require_grid=False)

    def _database_without_roster_proof(self, name, group=None):
        """Copy the fixture database and drop roster proof, of one group or of all."""
        path = self.temp_path / name
        shutil.copyfile(self.db_path, path)
        connection = sqlite3.connect(path)
        proof = "evidence_type='wikipedia_revision'"
        if group is None:
            connection.execute(f"DELETE FROM fact_evidence WHERE {proof}")  # noqa: S608  # proof is a literal SQL predicate in test
            # One decade only, so that the grid cannot be generated again.
            connection.execute("UPDATE facts SET value_time='2010' WHERE predicate='formed_on'")
        else:
            connection.execute(
                f"DELETE FROM fact_evidence WHERE {proof} AND fact_id IN ("  # noqa: S608  # proof is a literal SQL predicate in test
                "SELECT f.id FROM facts f JOIN entities e ON e.id=f.subject_entity_id "
                "WHERE f.predicate='has_member' AND e.wikidata_id=?)",
                (group,),
            )
        connection.commit()
        connection.close()
        return path

    @staticmethod
    def _member_answer(grid):
        """Return a group whose answer in some cell depends on a member count."""
        for cell in grid["cells"]:
            row = grid["row_criteria"][cell["row_index"]]
            col = grid["col_criteria"][cell["col_index"]]
            if "has_member" in (row["category"], col["category"]):
                return cell["valid_entity_ids"][0]
        raise AssertionError("fixture grid has no member-count criterion")

    def _assert_policy_compatible(self, output_dir, database):
        grid = json.loads((output_dir / "grid.daily.json").read_text(encoding="utf-8"))
        connection = sqlite3.connect(database)
        try:
            self.assertIsNone(grid_incompatibility(connection, grid))
        finally:
            connection.close()
        return grid

    def test_promotion_replaces_a_grid_the_current_policy_no_longer_admits(self):
        output_dir = self.temp_path / "promote_incompatible"
        self.published(output_dir, dict(reference_date="2026-09-18", ahead=True))
        stale = json.loads((output_dir / "next" / "grid.daily.json").read_text(encoding="utf-8"))
        group = self._member_answer(stale)
        database = self._database_without_roster_proof("promote.db", group)
        next_connections = (output_dir / "next" / "connections.daily.json").read_bytes()

        result = run_daily_puzzles(
            database=database, output_dir=output_dir, reference_date="2026-09-19"
        )

        self.assertTrue(result["promoted_from_next"])
        self.assertEqual(result["grid_revalidated"]["action"], "regenerated")
        self.assertEqual(result["grid_revalidated"]["previous_grid_id"], stale["grid_id"])
        self.assertIn("no longer admits", result["grid_revalidated"]["reason"])
        grid = self._assert_policy_compatible(output_dir, database)
        self.assertEqual(result["grid_id"], grid["grid_id"])
        self.assertNotEqual(grid["grid_id"], stale["grid_id"])
        marker = json.loads((output_dir / "grid-publication.2026-09-19.json").read_text())
        self.assertEqual(marker["replaces"], [stale["grid_id"]])
        self.assertEqual(marker["grid_id"], grid["grid_id"])
        self.assertEqual((output_dir / "next" / "grid.daily.json").read_bytes(), (output_dir / "grid.daily.json").read_bytes())
        self.assertEqual(
            (output_dir / "grid.2026-09-19.json").read_bytes(),
            (output_dir / "grid.daily.json").read_bytes(),
        )
        self.assertEqual(
            (output_dir / "next" / "grid.2026-09-19.json").read_bytes(),
            (output_dir / "next" / "grid.daily.json").read_bytes(),
        )
        self.assertEqual(grid["reference_date"], "2026-09-19")
        self.assertEqual((output_dir / "connections.daily.json").read_bytes(), next_connections)
        verify_artifacts(output_dir, require_grid=True)

    def test_kept_day_replaces_an_incompatible_grid_and_keeps_a_compatible_one(self):
        output_dir = self.temp_path / "keep_incompatible"
        [first] = self.published(output_dir, dict(reference_date="2026-09-18"))
        stale_bytes = (output_dir / "grid.daily.json").read_bytes()
        # An unrelated historical marker cannot block today's other artifacts.
        (output_dir / "grid-publication.2000-01-01.json").write_text('{"schema_version":"invalid"}')
        again = run_daily_puzzles(
            database=self.db_path, output_dir=output_dir, reference_date="2026-09-18"
        )
        self.assertTrue(again["already_published"])
        self.assertIsNone(again["grid_revalidated"])
        self.assertEqual((output_dir / "grid.daily.json").read_bytes(), stale_bytes)

        group = self._member_answer(json.loads(stale_bytes))
        database = self._database_without_roster_proof("keep.db", group)
        kept = run_daily_puzzles(
            database=database, output_dir=output_dir, reference_date="2026-09-18"
        )

        self.assertTrue(kept["already_published"])
        self.assertEqual(kept["grid_revalidated"]["action"], "regenerated")
        self.assertEqual(kept["grid_revalidated"]["previous_grid_id"], first["grid_id"])
        grid = self._assert_policy_compatible(output_dir, database)
        self.assertEqual(grid["reference_date"], "2026-09-18")
        self.assertEqual(kept["grid_id"], grid["grid_id"])
        self.assertEqual(
            (output_dir / "grid.2026-09-18.json").read_bytes(),
            (output_dir / "grid.daily.json").read_bytes(),
        )

    def test_board_swap_gate_accepts_the_grid_swap_the_runner_declares(self):
        repo = self.temp_path / "repo"
        output_dir = repo / "data"
        repo.mkdir()
        init_repo(repo)
        [first] = self.published(output_dir, dict(reference_date="2026-09-18"))
        self.assertEqual(first["board_swaps"], [])
        commit_data(repo)
        group = self._member_answer(json.loads((output_dir / "grid.daily.json").read_text()))
        database = self._database_without_roster_proof("declared.db", group)

        kept = run_daily_puzzles(
            database=database, output_dir=output_dir, reference_date="2026-09-18"
        )

        self.assertEqual(
            [(swap["game"], swap["date"]) for swap in kept["board_swaps"]], [("grid", "2026-09-18")]
        )
        accepted, refused = check_board_swaps(
            repo, "data", "HEAD", {"regenerate": False, "swaps": kept["board_swaps"]}
        )
        self.assertEqual((len(accepted), refused), (1, []))
        self.assertIn("grid for 2026-09-18", accepted[0])
        # The same replacement without the runner's declaration is refused.
        refused = check_board_swaps(repo, "data", "HEAD", {"regenerate": False, "swaps": []})[1]
        self.assertEqual(len(refused), 1)
        self.assertIn("grid for 2026-09-18", refused[0])

    def test_kept_day_drops_an_incompatible_grid_when_none_can_be_generated(self):
        output_dir = self.temp_path / "keep_dropped"
        self.published(output_dir, dict(reference_date="2026-09-18"))
        connections = (output_dir / "connections.daily.json").read_bytes()
        database = self._database_without_roster_proof("dropped.db")

        with redirect_stderr(io.StringIO()):
            kept = run_daily_puzzles(
                database=database, output_dir=output_dir, reference_date="2026-09-18"
            )

        self.assertEqual(kept["grid_revalidated"]["action"], "removed")
        self.assertIn("3x3", kept["grid_revalidated"]["error"])
        self.assertIsNone(kept["grid_id"])
        self.assertTrue(kept["grid_skipped"]["published_without_grid"])
        self.assertFalse((output_dir / "grid.daily.json").exists())
        self.assertFalse((output_dir / "grid.2026-09-18.json").exists())
        self.assertEqual((output_dir / "connections.daily.json").read_bytes(), connections)
        verify_artifacts(output_dir, require_grid=False)

    def test_promotion_failure_removes_rejected_next_and_publishes_tombstone(self):
        output_dir = self.temp_path / "promotion_failure"
        self.published(output_dir, dict(reference_date="2026-09-18", ahead=True))
        next_dir = output_dir / "next"
        # daily-set.json changes too: it records the grid the day lost.
        other_bytes = {
            p.name: p.read_bytes() for p in next_dir.glob("*.json")
            if not p.name.startswith("grid") and p.name != "daily-set.json"
        }
        rejected = json.loads((next_dir / "grid.daily.json").read_text())["grid_id"]
        database = self._database_without_roster_proof("promotion-failure.db")
        result = run_daily_puzzles(database=database, output_dir=output_dir, reference_date="2026-09-19")
        self.assertEqual(result["grid_revalidated"]["action"], "removed")
        for directory in (output_dir, next_dir):
            self.assertFalse((directory / "grid.daily.json").exists())
            marker = json.loads((directory / "grid-publication.2026-09-19.json").read_text())
            self.assertIsNone(marker["grid_id"])
            self.assertEqual(marker["replaces"], [rejected])
            for name, content in other_bytes.items():
                self.assertEqual((directory / name).read_bytes(), content)
            omitted = json.loads((directory / "daily-set.json").read_text())["omitted"]
            self.assertIn("published grid no longer eligible", omitted["grid"])
            verify_artifacts(directory, require_grid=False)
        again = run_daily_puzzles(database=database, output_dir=output_dir, reference_date="2026-09-19")
        self.assertIsNone(again["grid_id"])
        self.assertEqual(json.loads((output_dir / "grid-publication.2026-09-19.json").read_text())["replaces"], [rejected])

    def test_generation_failure_does_not_reuse_a_grid_the_current_policy_rejects(self):
        output_dir = self.temp_path / "fallback_incompatible"
        self.published(output_dir, dict(reference_date="2026-09-18"))
        previous = (output_dir / "grid.daily.json").read_bytes()
        database = self._database_without_roster_proof("fallback.db")

        # Natural failure: no complete rosters and a single decade remain.
        with redirect_stderr(io.StringIO()):
            result = run_daily_puzzles(
                database=database, output_dir=output_dir, reference_date="2026-09-19"
            )

        self.assertTrue(previous)
        self.assertIsNone(result["grid_reused"])
        self.assertIsNone(result["grid_id"])
        self.assertIn("3x3", result["grid_skipped"]["error"])
        self.assertIn("no longer admits", result["grid_skipped"]["previous_invalid"])
        self.assertFalse((output_dir / "grid.daily.json").exists())
        connections = json.loads((output_dir / "connections.daily.json").read_text(encoding="utf-8"))
        self.assertEqual(connections["reference_date"], "2026-09-19")
        verify_artifacts(output_dir, require_grid=False)

    def test_grid_bytes_do_not_depend_on_local_revision_ids(self):
        connection = sqlite3.connect(self.db_path)
        connection.row_factory = sqlite3.Row
        # Each group gets a second complete list in a newer revision, inserted
        # under local ids that sort before and after the original ones.
        for row in connection.execute(
            "SELECT id, source_page_id, external_revision_id FROM source_revisions"
        ).fetchall():
            connection.execute(
                "INSERT INTO source_revisions VALUES (?, ?, ?)",
                (row["id"] + 1000, row["source_page_id"], row["external_revision_id"] + 100000),
            )
            for evidence in connection.execute(
                "SELECT fact_id, source_key, locator, snippet FROM fact_evidence "
                "WHERE source_revision_id=? AND evidence_type='wikipedia_revision'",
                (row["id"],),
            ).fetchall():
                connection.execute(
                    "INSERT INTO fact_evidence(fact_id, evidence_type, source_key, locator, "
                    "source_revision_id, snippet) VALUES (?, 'wikipedia_revision', ?, ?, ?, ?)",
                    (
                        evidence["fact_id"],
                        evidence["source_key"],
                        evidence["locator"].replace(
                            f"revid={row['external_revision_id']}",
                            f"revid={row['external_revision_id'] + 100000}",
                        ),
                        row["id"] + 1000,
                        evidence["snippet"],
                    ),
                )
        connection.commit()
        first = generate_daily_grid(connection, reference_date=date(2026, 10, 25))
        connection.execute("UPDATE source_revisions SET id=id+2000 WHERE id<1000")
        connection.execute("UPDATE fact_evidence SET source_revision_id=source_revision_id+2000 WHERE source_revision_id<1000")
        connection.commit()
        second = generate_daily_grid(connection, reference_date=date(2026, 10, 25))
        connection.close()

        self.assertEqual(first["dataset_version"], second["dataset_version"])
        self.assertEqual(first["grid_id"], second["grid_id"])
        self.assertEqual(json.dumps(first, sort_keys=True), json.dumps(second, sort_keys=True))
        revisions = {item["revision_id"] for cell in first["cells"] for item in cell["evidence"]}
        self.assertTrue(any(revision > 100000 for revision in revisions))

    def test_ahead_run_publishes_neither_day_with_a_rejected_grid(self):
        output_dir = self.temp_path / "ahead_fallback"
        self.published(output_dir, dict(reference_date="2026-09-18"))
        database = self._database_without_roster_proof("ahead.db")

        with redirect_stderr(io.StringIO()):
            result = run_daily_puzzles(
                database=database, output_dir=output_dir, reference_date="2026-09-19", ahead=True
            )

        self.assertIn("no longer admits", result["grid_skipped"]["previous_invalid"])
        self.assertIsNone(result["next"]["grid_skipped"]["previous_invalid"])
        self.assertFalse((output_dir / "grid.daily.json").exists())
        self.assertFalse((output_dir / "next" / "grid.daily.json").exists())

    def test_ahead_publishes_the_next_day_under_next(self):
        output_dir = self.temp_path / "ahead"
        result = run_daily_puzzles(
            database=self.db_path, output_dir=output_dir, reference_date="2026-09-18", ahead=True
        )
        self.assertEqual(result["next"]["reference_date"], "2026-09-19")
        for name, directory, expected in (
            ("connections.daily.json", output_dir, "2026-09-18"),
            ("connections.daily.json", output_dir / "next", "2026-09-19"),
            ("word-search.daily.json", output_dir / "next", "2026-09-19"),
            ("code-groups.daily.json", output_dir / "next", "2026-09-19"),
        ):
            payload = json.loads((directory / name).read_text(encoding="utf-8"))
            self.assertEqual(payload["reference_date"], expected)
        manifest = json.loads((output_dir / "next" / "manifest-v2.json").read_text(encoding="utf-8"))
        daily = json.loads(
            (output_dir / "next" / manifest["sessions"]["daily.en.standard"]["path"]).read_text(encoding="utf-8")
        )
        self.assertEqual(daily["config"]["seed"], "kpop-daily-2026-09-19")
        self.assertEqual(run_daily_puzzles(output_dir=output_dir, verify_only=True)["status"], "verified")

    def test_next_run_promotes_the_set_published_ahead(self):
        output_dir = self.temp_path / "promote"
        self.published(output_dir, dict(reference_date="2026-09-18", ahead=True))
        ahead_files = {
            path.name: path.read_bytes() for path in (output_dir / "next").iterdir() if path.is_file()
        }
        generated_dates = []
        original = generate_daily_puzzles

        def recording(connection, reference_date=None, **kwargs):
            generated_dates.append(reference_date)
            return original(connection, reference_date=reference_date, **kwargs)

        with patch("kpop_scraping.daily_puzzles_runner.generate_daily_puzzles", side_effect=recording):
            result = run_daily_puzzles(
                database=self.db_path, output_dir=output_dir, reference_date="2026-09-19", ahead=True
            )

        self.assertTrue(result["promoted_from_next"])
        self.assertEqual(generated_dates, ["2026-09-20"])
        for name, content in ahead_files.items():
            self.assertEqual((output_dir / name).read_bytes(), content, name)
        next_connections = json.loads((output_dir / "next" / "connections.daily.json").read_text(encoding="utf-8"))
        self.assertEqual(next_connections["reference_date"], "2026-09-20")

    def test_day_drawing_release_theme_publishes_without_release_facts(self):
        # Imported here: test_timeline_generator imports this module.
        from tests.test_timeline_generator import (
            RELEASE_DATES,
            add_release,
            first_release_theme_date,
        )

        with_releases = self.temp_path / "with-releases.db"
        shutil.copyfile(self.db_path, with_releases)
        conn = sqlite3.connect(str(with_releases))
        conn.row_factory = sqlite3.Row
        try:
            for index, released_on in enumerate(RELEASE_DATES):
                add_release(conn, f"Q900{index}", f"Album {index}", released_on, f"Q{101 + index}")
            conn.commit()
            reference = first_release_theme_date(conn)
        finally:
            conn.close()

        # The fixture's own releases have no valid QID, so the release pool
        # is empty here and the timeline must fall back to another theme.
        output_dir = self.temp_path / "release-fallback"
        result = run_daily_puzzles(
            database=self.db_path, output_dir=output_dir, reference_date=reference.isoformat()
        )
        timeline = json.loads((output_dir / "timeline.daily.json").read_text(encoding="utf-8"))
        validate_timeline_puzzle(timeline)
        self.assertEqual(result["timeline_id"], timeline["puzzle_id"])
        self.assertNotEqual(timeline["theme"]["en"], "Releases")

    def test_promotes_a_v1_timeline_published_before_the_v2_bump(self):
        output_dir = self.temp_path / "promote-v1"
        self.published(output_dir, dict(reference_date="2026-09-18", ahead=True))
        next_timeline_path = output_dir / "next" / "timeline.daily.json"
        legacy = json.loads(next_timeline_path.read_text(encoding="utf-8"))
        legacy["schema_version"] = "kpop-timeline-puzzle-v1"
        legacy["puzzle_id"] = compute_timeline_puzzle_id(legacy)
        legacy_bytes = json.dumps(legacy).encode("utf-8")
        next_timeline_path.write_bytes(legacy_bytes)
        (
            output_dir / "next" / f"timeline.{legacy['reference_date']}.json"
        ).write_bytes(legacy_bytes)

        result = run_daily_puzzles(
            database=self.db_path, output_dir=output_dir, reference_date="2026-09-19", ahead=True
        )

        self.assertTrue(result["promoted_from_next"])
        promoted = json.loads((output_dir / "timeline.daily.json").read_text(encoding="utf-8"))
        self.assertEqual(promoted["schema_version"], "kpop-timeline-puzzle-v1")
        self.assertEqual(result["timeline_id"], legacy["puzzle_id"])
        fresh = json.loads(next_timeline_path.read_text(encoding="utf-8"))
        self.assertEqual(fresh["schema_version"], "kpop-timeline-puzzle-v2")

    def test_rerun_keeps_the_published_day_unless_regenerated(self):
        output_dir = self.temp_path / "rerun"
        self.published(output_dir, dict(reference_date="2026-09-18"))
        published = (output_dir / "connections.daily.json").read_bytes()
        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_daily_puzzles",
            side_effect=AssertionError("the day must not be generated again"),
        ):
            result = run_daily_puzzles(database=self.db_path, output_dir=output_dir, reference_date="2026-09-18")
        self.assertTrue(result["already_published"])
        self.assertEqual((output_dir / "connections.daily.json").read_bytes(), published)

        with patch("kpop_scraping.daily_puzzles_runner.generate_daily_puzzles", wraps=generate_daily_puzzles) as generate:
            run_daily_puzzles(
                database=self.db_path, output_dir=output_dir, reference_date="2026-09-18", regenerate=True
            )
        self.assertEqual(generate.call_count, 1)

    def test_dated_connections_follow_each_published_day(self):
        output_dir = self.temp_path / "archive"
        run_daily_puzzles(
            database=self.db_path, output_dir=output_dir, reference_date="2026-09-18", ahead=True
        )
        run_daily_puzzles(
            database=self.db_path, output_dir=output_dir, reference_date="2026-09-19", ahead=True
        )
        root = sorted(path.name for path in output_dir.glob("connections.2026-*.json"))
        self.assertEqual(root, ["connections.2026-09-18.json", "connections.2026-09-19.json"])
        nxt = sorted(path.name for path in (output_dir / "next").glob("connections.2026-*.json"))
        self.assertEqual(nxt, ["connections.2026-09-20.json"])
        for directory, day in ((output_dir, "2026-09-19"), (output_dir / "next", "2026-09-20")):
            self.assertEqual(
                (directory / f"connections.{day}.json").read_bytes(),
                (directory / "connections.daily.json").read_bytes(),
            )
        with redirect_stdout(io.StringIO()):
            code = web_publish_main([
                "--output-dir", str(output_dir), "--verify", "--require-grid", "--require-connections",
                "--require-name-guess", "--require-word-search", "--require-timeline",
                "--require-daily-archives",
            ])
        self.assertEqual(code, 0)
        for game in ("grid", "connections", "name-guess", "word-search", "timeline", "code-groups", "crossword", "strands"):
            for directory, day in ((output_dir, "2026-09-19"), (output_dir / "next", "2026-09-20")):
                dated = directory / f"{game}.{day}.json"
                if not dated.is_file():
                    continue
                daily = directory / f"{game}.daily.json"
                self.assertEqual(dated.read_bytes(), daily.read_bytes(), msg=dated.name)

    def test_a_set_published_before_the_archive_gets_its_dated_copy(self):
        output_dir = self.temp_path / "archive-migration"
        self.published(output_dir, dict(reference_date="2026-09-18", ahead=True))
        for path in [*output_dir.glob("connections.2026-*.json"), *(output_dir / "next").glob("connections.2026-*.json")]:
            path.unlink()
        before = (output_dir / "connections.daily.json").read_bytes()

        kept = run_daily_puzzles(database=self.db_path, output_dir=output_dir, reference_date="2026-09-18")

        self.assertTrue(kept["already_published"])
        self.assertEqual((output_dir / "connections.daily.json").read_bytes(), before)
        self.assertEqual((output_dir / "connections.2026-09-18.json").read_bytes(), before)
        self.assertTrue((output_dir / "next" / "connections.2026-09-19.json").is_file())

        (output_dir / "next" / "connections.2026-09-19.json").unlink()
        promoted = run_daily_puzzles(database=self.db_path, output_dir=output_dir, reference_date="2026-09-19")

        self.assertTrue(promoted["promoted_from_next"])
        self.assertEqual(
            (output_dir / "connections.2026-09-19.json").read_bytes(),
            (output_dir / "connections.daily.json").read_bytes(),
        )
        self.assertTrue((output_dir / "connections.2026-09-18.json").is_file())

    def test_archive_migration_leaves_an_unreadable_board_alone(self):
        directory = self.temp_path / "unreadable"
        directory.mkdir()
        self.assertIsNone(archive_connections_day(directory))
        (directory / "connections.daily.json").write_text("{corrupt", encoding="utf-8")
        self.assertIsNone(archive_connections_day(directory))
        self.assertEqual(sorted(path.name for path in directory.iterdir()), ["connections.daily.json"])

    def test_a_dry_run_writes_no_dated_copy(self):
        output_dir = self.temp_path / "archive-dry"
        self.published(output_dir, dict(reference_date="2026-09-18"))
        for path in output_dir.glob("connections.2026-*.json"):
            path.unlink()
        run_daily_puzzles(database=self.db_path, output_dir=output_dir, reference_date="2026-09-19", dry_run=True)
        self.assertEqual(list(output_dir.glob("connections.2026-*.json")), [])

    def test_served_next_day_is_archived_when_a_cron_day_is_missed(self):
        output_dir = self.temp_path / "archive-missed-day"
        self.published(output_dir, dict(reference_date="2026-09-18", ahead=True))
        served_next_bytes = (output_dir / "next" / "connections.2026-09-19.json").read_bytes()

        run_daily_puzzles(database=self.db_path, output_dir=output_dir, reference_date="2026-09-20", ahead=True)

        self.assertTrue((output_dir / "connections.2026-09-18.json").is_file())
        self.assertEqual((output_dir / "connections.2026-09-19.json").read_bytes(), served_next_bytes)
        self.assertTrue((output_dir / "connections.2026-09-20.json").is_file())
        self.assertTrue((output_dir / "next" / "connections.2026-09-21.json").is_file())
        self.assertFalse((output_dir / "next" / "connections.2026-09-19.json").exists())
        verify_artifacts(
            output_dir,
            require_grid=False,
            require_code_groups=False,
        )

    def test_served_next_day_adoption_refuses_conflicting_root_copy(self):
        output_dir = self.temp_path / "archive-missed-conflict"
        self.published(output_dir, dict(reference_date="2026-09-18", ahead=True))
        served = json.loads((output_dir / "next" / "connections.2026-09-19.json").read_text(encoding="utf-8"))
        conflicting = {**served, "puzzle_id": "0" * 64}
        root_copy = output_dir / "connections.2026-09-19.json"
        root_copy.write_text(json.dumps(conflicting), encoding="utf-8")
        before = root_copy.read_bytes()

        with self.assertRaisesRegex(ValueError, "different connections board for 2026-09-19"):
            run_daily_puzzles(database=self.db_path, output_dir=output_dir, reference_date="2026-09-20", ahead=True)
        self.assertEqual(root_copy.read_bytes(), before)

    def test_sync_dated_archive_board_rewrites_and_removes_grid_and_crossword(self):
        output_dir = self.temp_path / "dated-sync"
        self.published(
            output_dir,
            dict(reference_date="2026-09-17"),
            dict(reference_date="2026-09-18"),
        )
        day = "2026-09-18"
        for game in ("grid", "crossword"):
            daily = output_dir / f"{game}.daily.json"
            dated = output_dir / f"{game}.{day}.json"
            self.assertTrue(daily.is_file(), msg=game)
            self.assertTrue(dated.is_file(), msg=game)
            stale = {**json.loads(dated.read_text(encoding="utf-8")), "stale_marker": True}
            dated.write_text(json.dumps(stale), encoding="utf-8")
            sync_dated_archive_board(output_dir, game, day)
            self.assertEqual(dated.read_bytes(), daily.read_bytes(), msg=game)
            daily.unlink()
            sync_dated_archive_board(output_dir, game, day)
            self.assertFalse(dated.exists(), msg=game)

    def test_regenerate_omitting_crossword_removes_that_days_dated_copy(self):
        conn = sqlite3.connect(self.db_path)
        conn.execute(
            """UPDATE facts SET statement_id=(SELECT wikidata_id FROM entities
               WHERE id=subject_entity_id)||'$'||statement_id
               WHERE predicate='has_member'"""
        )
        conn.commit()
        conn.close()

        output_dir = self.temp_path / "regen-omit-crossword"
        published_set(
            output_dir,
            self.db_path,
            dict(reference_date="2026-09-18"),
            dict(reference_date="2026-09-19"),
            seed=_seed_omitted_crossword_eve,
        )
        day = "2026-09-19"
        previous = "2026-09-18"
        crossword = json.loads((output_dir / "crossword.daily.json").read_text(encoding="utf-8"))
        self.assertEqual(crossword["status"], "ready")
        self.assertEqual(crossword["reference_date"], day)
        previous_bytes = (output_dir / f"crossword.{previous}.json").read_bytes()
        self.assertTrue((output_dir / f"crossword.{day}.json").is_file())

        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_daily_crossword",
            side_effect=MemoryError(),
        ):
            run_daily_puzzles(
                database=self.db_path,
                output_dir=output_dir,
                reference_date=day,
                regenerate=True,
            )

        self.assertFalse((output_dir / "crossword.daily.json").exists())
        self.assertFalse((output_dir / f"crossword.{day}.json").exists())
        self.assertEqual(
            (output_dir / f"crossword.{previous}.json").read_bytes(), previous_bytes
        )
        verify_artifacts(output_dir, require_grid=False, require_code_groups=False)

    def test_regenerate_omitting_grid_removes_that_days_dated_copy(self):
        output_dir = self.temp_path / "regen-omit-grid"
        self.published(
            output_dir,
            dict(reference_date="2026-09-17"),
            dict(reference_date="2026-09-18"),
        )
        day = "2026-09-18"
        previous = "2026-09-17"
        previous_bytes = (output_dir / f"grid.{previous}.json").read_bytes()
        stale_grid = output_dir / "grid.daily.json"
        stale_payload = json.loads(stale_grid.read_text(encoding="utf-8"))
        member_criterion = next(
            criterion
            for axis in ("row_criteria", "col_criteria")
            for criterion in stale_payload[axis]
            if criterion["category"] == "has_member"
        )
        other_axis = (
            "col_criteria"
            if member_criterion in stale_payload["row_criteria"]
            else "row_criteria"
        )
        stale_payload[other_axis][0] = dict(member_criterion)
        stale_grid.write_text(json.dumps(stale_payload), encoding="utf-8")

        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_daily_grid",
            side_effect=ValueError("Unable to generate a solvable 3x3 intersection grid"),
        ):
            run_daily_puzzles(
                database=self.db_path,
                output_dir=output_dir,
                reference_date=day,
                regenerate=True,
            )

        self.assertFalse((output_dir / "grid.daily.json").exists())
        self.assertFalse((output_dir / f"grid.{day}.json").exists())
        self.assertEqual((output_dir / f"grid.{previous}.json").read_bytes(), previous_bytes)
        verify_artifacts(output_dir, require_grid=False, require_code_groups=False)

    def test_next_directory_keeps_only_one_day(self):
        output_dir = self.temp_path / "prune"
        self.published(output_dir, dict(reference_date="2026-09-18", ahead=True))
        stale = output_dir / "next" / "session.daily.en.standard.0000.json"
        stale.write_text("{}", encoding="utf-8")
        run_daily_puzzles(database=self.db_path, output_dir=output_dir, reference_date="2026-09-19", ahead=True)
        self.assertFalse(stale.exists())

    def test_generates_the_day_when_next_holds_another_date(self):
        output_dir = self.temp_path / "gap"
        self.published(output_dir, dict(reference_date="2026-09-18", ahead=True))
        result = run_daily_puzzles(database=self.db_path, output_dir=output_dir, reference_date="2026-09-21")
        self.assertNotIn("promoted_from_next", result)
        connections = json.loads((output_dir / "connections.daily.json").read_text(encoding="utf-8"))
        self.assertEqual(connections["reference_date"], "2026-09-21")

    def test_missing_next_directory_generates_and_publishes_the_day(self):
        # A stale next/ set removed by hand (as done for the pre-#87 grid)
        # must lead the runner to generate the day from the database.
        output_dir = self.temp_path / "no_next"
        self.published(output_dir, dict(reference_date="2026-09-18", ahead=True))
        shutil.rmtree(output_dir / NEXT_DIRNAME)

        # The cron always runs with --ahead, so the second call mirrors it.
        result = run_daily_puzzles(database=self.db_path, output_dir=output_dir, reference_date="2026-09-19", ahead=True)

        self.assertNotIn("promoted_from_next", result)
        self.assertFalse(result.get("already_published", False))
        connections = json.loads((output_dir / "connections.daily.json").read_text(encoding="utf-8"))
        self.assertEqual(connections["reference_date"], "2026-09-19")
        grid = json.loads((output_dir / "grid.daily.json").read_text(encoding="utf-8"))
        validate_intersection_grid(grid)
        verify_artifacts(output_dir)

    def test_cli_warns_in_github_actions_when_grid_is_kept(self):
        out_dir = self.temp_path / "cli_kept_grid"
        self.published(out_dir, dict(reference_date="2026-09-18"))
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_daily_grid",
            side_effect=ValueError("Unable to generate a solvable 3x3 intersection grid"),
        ), patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}), redirect_stdout(stdout), redirect_stderr(stderr):
            code = daily_puzzles_cli.main(
                ["--database", str(self.db_path), "--output-dir", str(out_dir), "--date", "2026-09-19"]
            )
        self.assertEqual(code, 0)
        self.assertIn("::warning title=Daily grid not updated::Grid kept from 2026-09-18", stdout.getvalue())
        self.assertIn("WARNING: Grid kept from 2026-09-18", stderr.getvalue())

    def test_cli_execution_success_and_verify(self):
        out_dir = self.temp_path / "cli_out"

        # 1. Run generation via CLI
        code = daily_puzzles_cli.main([
            "--database", str(self.db_path),
            "--output-dir", str(out_dir),
            "--date", "2026-09-18",
        ])
        self.assertEqual(code, 0)
        self.assertTrue((out_dir / "grid.daily.json").is_file())
        self.assertTrue((out_dir / "timeline.daily.json").is_file())

        # 2. Run verify via CLI
        verify_code = daily_puzzles_cli.main([
            "--output-dir", str(out_dir),
            "--verify",
        ])
        self.assertEqual(verify_code, 0)

        # 3. Dry-run via CLI
        dry_out = self.temp_path / "cli_dry_out"
        dry_code = daily_puzzles_cli.main([
            "--database", str(self.db_path),
            "--output-dir", str(dry_out),
            "--date", "2026-09-18",
            "--dry-run",
        ])
        self.assertEqual(dry_code, 0)
        self.assertFalse(dry_out.exists())

        # 4. Database missing returns 1
        missing_code = daily_puzzles_cli.main([
            "--database", str(self.temp_path / "no_such.db"),
            "--output-dir", str(out_dir),
        ])
        self.assertEqual(missing_code, 1)


class ConnectionsPartitionOnKeepTests(unittest.TestCase):
    """A kept or promoted connections board must still have one solution in the database."""

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.temp_path = Path(self.temp_dir.name)
        self.db_path = self.temp_path / "kpop.db"
        build_test_database(self.db_path).close()
        self.out_dir = self.temp_path / "data"
        reuse_quiz(self)

    def tearDown(self):
        self.temp_dir.cleanup()

    def published(self, *runs):
        """Copy the set ``runs`` publish into ``out_dir`` (see tests.daily_fixtures)."""
        return published_set(self.out_dir, self.db_path, *runs)

    def make_ambiguous(self, board_dir: Path) -> None:
        """Let two groups of different label categories satisfy each other's label.

        Swapping them gives a second partition of the same 16 groups.
        """
        board = json.loads((board_dir / "connections.daily.json").read_text(encoding="utf-8"))
        label_qid = {"label_hybe": "Q106399432", "label_jyp": "Q483238", "label_sm": "Q483957"}
        labelled = [c for c in board["categories"] if c["id"] in label_qid]
        self.assertEqual(len(labelled), 2, "the fixture day needs two label categories")
        first, second = labelled
        conn = sqlite3.connect(self.db_path)
        for number, (member, category) in enumerate(
            [(first["item_ids"][0], second), (second["item_ids"][0], first)]
        ):
            fact = conn.execute(
                """
                INSERT INTO facts(
                    statement_id, subject_entity_id, predicate, property_id, rank,
                    value_wikidata_id, value_entity_id, status, quality_flags_json
                ) VALUES (?, (SELECT id FROM entities WHERE wikidata_id = ?), 'record_label', 'P264',
                    'normal', ?, (SELECT id FROM entities WHERE wikidata_id = ?), 'accepted', '[]')
                """,
                (f"stmt-swap-{number}", member, label_qid[category["id"]], label_qid[category["id"]]),
            )
            conn.execute(
                """
                INSERT INTO fact_evidence(
                    fact_id, evidence_type, source_key, locator, reference_hash, wikidata_snapshot_id
                ) VALUES (?, 'wikidata_reference', 'domain:example.com', 'claims/P264/ref', 'ref1', 1)
                """,
                (fact.lastrowid,),
            )
        conn.commit()
        conn.close()

    def test_kept_board_with_one_solution_is_reported_as_checked(self):
        self.published(dict(reference_date="2026-09-18"))
        kept = run_daily_puzzles(
            database=self.db_path, output_dir=self.out_dir, reference_date="2026-09-18"
        )
        self.assertTrue(kept["already_published"])
        self.assertEqual(kept["connections_partition"], {"checked": True, "reason": None})

    def run_cli(self, *args: str) -> tuple[int, str, str]:
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}), redirect_stdout(
            stdout
        ), redirect_stderr(stderr):
            code = daily_puzzles_cli.main(
                ["--database", str(self.db_path), "--output-dir", str(self.out_dir), *args]
            )
        return code, stdout.getvalue(), stderr.getvalue()

    def ambiguity_warnings(self, stdout: str) -> list[str]:
        return [
            line for line in stdout.splitlines()
            if line.startswith("::warning title=Daily connections ambiguous::")
        ]

    def test_kept_board_with_an_ambiguous_partition_is_kept_and_reported(self):
        self.published(dict(reference_date="2026-09-18"))
        saved = (self.out_dir / "connections.daily.json").read_bytes()
        self.make_ambiguous(self.out_dir)
        code, stdout, _ = self.run_cli("--date", "2026-09-18")
        self.assertEqual(code, 0)
        self.assertEqual((self.out_dir / "connections.daily.json").read_bytes(), saved)
        self.assertEqual(len(self.ambiguity_warnings(stdout)), 1)
        kept = run_daily_puzzles(
            database=self.db_path, output_dir=self.out_dir, reference_date="2026-09-18"
        )
        self.assertTrue(kept["already_published"])
        self.assertEqual(kept["connections_partition"], {"checked": True, "reason": "ambiguous"})
        # The board is still published, so the day's record does not list it.
        self.assertNotIn("connections", read_daily_set(self.out_dir)["omitted"])
        self.assertEqual(kept["board_swaps"], [])

    def test_promoted_board_with_an_ambiguous_partition_is_kept_and_the_run_goes_on(self):
        repo = self.temp_path / "repo"
        repo.mkdir()
        init_repo(repo)
        self.out_dir = repo / "data"
        self.published(dict(reference_date="2026-09-17", ahead=True))
        next_dir = self.out_dir / NEXT_DIRNAME
        served = {
            path.name: path.read_bytes()
            for path in next_dir.glob("*.json")
            if path.name in DAILY_GAME_FILES.values()
        }
        self.assertIn("connections.daily.json", served)
        commit_data(repo)
        self.make_ambiguous(next_dir)

        swaps_file = self.temp_path / "board-swaps.json"
        code, stdout, _ = self.run_cli(
            "--ahead", "--date", "2026-09-18", "--board-swaps-file", str(swaps_file)
        )

        self.assertEqual(code, 0)
        warnings = self.ambiguity_warnings(stdout)
        self.assertEqual(len(warnings), 1)
        board = json.loads((self.out_dir / "connections.daily.json").read_text(encoding="utf-8"))
        self.assertIn(f"Connections board {board['puzzle_id']} of 2026-09-18", warnings[0])
        # Every game of the day is installed with the bytes already served.
        for name, content in served.items():
            self.assertEqual((self.out_dir / name).read_bytes(), content, name)
        self.assertEqual(read_daily_set(self.out_dir)["reference_date"], "2026-09-18")
        self.assertNotIn("connections", read_daily_set(self.out_dir)["omitted"])
        # The next day is generated whole, crossword history included.
        self.assertEqual(read_daily_set(next_dir)["reference_date"], "2026-09-19")
        self.assertTrue((next_dir / "connections.daily.json").is_file())
        self.assertIsNotNone(read_crossword_record(self.out_dir, "2026-09-18"))
        self.assertNotEqual(
            read_crossword_record(next_dir, "2026-09-19")["reason"], MISSING_CROSSWORD_HISTORY
        )
        # Keeping the served board is not a swap.
        self.assertEqual(json.loads(swaps_file.read_text()), {"regenerate": False, "swaps": []})
        self.assertEqual(
            check_board_swaps(repo, "data", "HEAD", json.loads(swaps_file.read_text())), ([], [])
        )
        with redirect_stdout(io.StringIO()):
            self.assertEqual(daily_puzzles_cli.main(["--output-dir", str(self.out_dir), "--verify"]), 0)
        verify_artifacts(self.out_dir, require_connections=True)
        verify_artifacts(next_dir, require_connections=True)

        # The day after the warning is promoted as usual.
        commit_data(repo)
        code, stdout, stderr = self.run_cli("--ahead", "--date", "2026-09-19")
        self.assertEqual(code, 0, stderr)
        self.assertIn("2026-09-19 promoted from next/", stdout)
        self.assertNotIn(MISSING_CROSSWORD_HISTORY, stdout + stderr)
        self.assertEqual(read_daily_set(next_dir)["reference_date"], "2026-09-20")

    def test_a_new_ambiguous_board_is_never_published(self):
        self.published(dict(reference_date="2026-09-17", ahead=True))
        from kpop_scraping import connections_generator

        # Every partition check finds a second solution: the promoted board
        # is kept, and no new board of the next day can be published.
        with patch.object(connections_generator, "count_valid_partitions", return_value=2):
            code, stdout, stderr = self.run_cli("--ahead", "--date", "2026-09-18")
        self.assertEqual(code, 0, stderr)
        self.assertEqual(len(self.ambiguity_warnings(stdout)), 1)
        self.assertTrue((self.out_dir / "connections.daily.json").is_file())
        next_dir = self.out_dir / NEXT_DIRNAME
        self.assertEqual(read_daily_set(next_dir)["reference_date"], "2026-09-19")
        self.assertFalse((next_dir / "connections.daily.json").exists())
        self.assertEqual(
            read_daily_set(next_dir)["omitted"]["connections"], "generation failed (ValueError)"
        )
        self.assertTrue((next_dir / "name-guess.daily.json").is_file())

    def test_regenerate_publishes_a_board_with_one_solution(self):
        self.published(dict(reference_date="2026-09-18", ahead=True))
        old = json.loads((self.out_dir / "connections.daily.json").read_text(encoding="utf-8"))
        self.make_ambiguous(self.out_dir)
        result = run_daily_puzzles(
            database=self.db_path, output_dir=self.out_dir, reference_date="2026-09-18",
            ahead=True, regenerate=True,
        )
        self.assertNotIn("connections_partition", result)
        conn = sqlite3.connect(self.db_path)
        conn.row_factory = sqlite3.Row
        try:
            with self.assertRaises(AmbiguousPartitionError):
                validate_connections_partition_unique(conn, old)
            for directory in (self.out_dir, self.out_dir / NEXT_DIRNAME):
                board = json.loads((directory / "connections.daily.json").read_text(encoding="utf-8"))
                validate_connections_partition_unique(conn, board)
        finally:
            conn.close()
        self.assertNotEqual(result["connections_id"], old["puzzle_id"])

    def test_next_day_reads_the_crossword_record_served_from_next(self):
        self.published(dict(reference_date="2026-09-17", ahead=True))
        next_dir = self.out_dir / NEXT_DIRNAME
        served = read_crossword_record(next_dir, "2026-09-18")
        self.assertIsNotNone(served)
        # The run of 2026-09-18 never installed its day, which the site
        # served from next/; the main directory has no record of it.
        self.assertIsNone(read_crossword_record(self.out_dir, "2026-09-18"))

        with redirect_stderr(io.StringIO()) as stderr:
            result = run_daily_puzzles(
                database=self.db_path, output_dir=self.out_dir, reference_date="2026-09-19"
            )

        self.assertNotIn(MISSING_CROSSWORD_HISTORY, stderr.getvalue())
        self.assertNotEqual((result["crossword_skipped"] or {}).get("reason"), MISSING_CROSSWORD_HISTORY)
        self.assertEqual(
            result["crossword_record"]["previous"], crossword_context_for("2026-09-19", served)
        )
        verify_crossword_history(self.out_dir, next_dir)

    def test_another_error_of_the_partition_check_stops_the_run(self):
        self.published(dict(reference_date="2026-09-17", ahead=True))
        from kpop_scraping import daily_puzzles_runner

        # Only an ambiguity keeps the board; any other failure of the check
        # leaves the served day as it was and fails the run.
        with patch.object(
            daily_puzzles_runner, "validate_connections_partition_unique",
            side_effect=ValueError("x"),
        ):
            code, _, stderr = self.run_cli("--ahead", "--date", "2026-09-18")
        self.assertEqual(code, 1)
        self.assertIn("Daily puzzles generation failed: x", stderr)
        self.assertEqual(read_daily_set(self.out_dir)["reference_date"], "2026-09-17")

    def recover_after_a_missing_day(self) -> tuple[bytes | None, bytes]:
        """Publish 2026-09-17 with 2026-09-18 ahead, skip the run of 2026-09-18
        (the site served it from next/) and run 2026-09-19.

        Returns the crossword artifact and record bytes of 2026-09-19.
        """
        self.published(dict(reference_date="2026-09-17", ahead=True))
        with redirect_stderr(io.StringIO()):
            result = run_daily_puzzles(
                database=self.db_path, output_dir=self.out_dir, reference_date="2026-09-19", ahead=True
            )
        self.assertNotEqual((result["crossword_skipped"] or {}).get("reason"), MISSING_CROSSWORD_HISTORY)
        artifact = self.out_dir / "crossword.daily.json"
        return (
            artifact.read_bytes() if artifact.is_file() else None,
            (self.out_dir / "crossword-publication.2026-09-19.json").read_bytes(),
        )

    def assert_crossword_kept(self, saved: tuple[bytes | None, bytes]) -> None:
        with redirect_stderr(io.StringIO()):
            kept = run_daily_puzzles(
                database=self.db_path, output_dir=self.out_dir, reference_date="2026-09-19", ahead=True
            )
        self.assertTrue(kept["already_published"])
        self.assertIsNone(kept["crossword_confirmed"])
        self.assertEqual(kept["board_swaps"], [])
        artifact = self.out_dir / "crossword.daily.json"
        self.assertEqual(artifact.read_bytes() if artifact.is_file() else None, saved[0])
        self.assertEqual(
            (self.out_dir / "crossword-publication.2026-09-19.json").read_bytes(), saved[1]
        )
        verify_crossword_history(self.out_dir, self.out_dir / NEXT_DIRNAME)

    def test_the_record_read_from_next_is_written_to_the_main_directory(self):
        saved = self.recover_after_a_missing_day()
        served = read_crossword_record(self.out_dir / NEXT_DIRNAME, "2026-09-18")
        self.assertEqual(read_crossword_record(self.out_dir, "2026-09-18"), served)
        self.assert_crossword_kept(saved)

    def test_a_dry_run_reads_the_record_in_next_without_writing_it(self):
        self.published(dict(reference_date="2026-09-17", ahead=True))
        with redirect_stderr(io.StringIO()):
            result = run_daily_puzzles(
                database=self.db_path, output_dir=self.out_dir, reference_date="2026-09-19",
                dry_run=True,
            )
        self.assertNotEqual((result["crossword_skipped"] or {}).get("reason"), MISSING_CROSSWORD_HISTORY)
        self.assertFalse((self.out_dir / "crossword-publication.2026-09-18.json").exists())

    def test_a_removed_next_does_not_take_the_previous_day_away(self):
        saved = self.recover_after_a_missing_day()
        shutil.rmtree(self.out_dir / NEXT_DIRNAME)
        self.assert_crossword_kept(saved)

    def test_a_kept_day_confirms_its_crossword_from_the_record_in_next(self):
        saved = self.recover_after_a_missing_day()
        # A set installed before the main directory kept that record.
        (self.out_dir / "crossword-publication.2026-09-18.json").unlink()
        self.assert_crossword_kept(saved)
        self.assertIsNotNone(read_crossword_record(self.out_dir, "2026-09-18"))

    def test_the_record_of_the_main_directory_wins_over_next(self):
        self.published(dict(reference_date="2026-09-17", ahead=True))
        main = read_crossword_record(self.out_dir, "2026-09-17")
        other = crossword_omission_record("2026-09-17", "a record that lost to the main directory")
        self.assertNotEqual(main, other)
        write_crossword_record(self.out_dir / NEXT_DIRNAME, other)
        self.assertEqual(
            confirmed_crossword_record(self.out_dir, "2026-09-17", self.out_dir / NEXT_DIRNAME), main
        )

    def test_a_record_in_next_that_is_not_a_file_counts_as_missing(self):
        self.published(dict(reference_date="2026-09-17", ahead=True))
        record = self.out_dir / NEXT_DIRNAME / "crossword-publication.2026-09-18.json"
        record.unlink()
        record.mkdir()
        self.assertIsNone(
            confirmed_crossword_record(self.out_dir, "2026-09-18", self.out_dir / NEXT_DIRNAME)
        )

    def test_an_unreadable_record_in_the_main_directory_fails_closed(self):
        """Only a record in next/ that cannot be read counts as missing.

        One in the main directory stops the run, so the copy from next/ never
        writes over it and the history keeps the damaged file in sight.
        """
        self.published(dict(reference_date="2026-09-17", ahead=True))
        record = self.out_dir / "crossword-publication.2026-09-18.json"
        self.assertIsNotNone(read_crossword_record(self.out_dir / NEXT_DIRNAME, "2026-09-18"))
        for damage in ("invalid json", "directory"):
            with self.subTest(damage=damage):
                if record.is_dir():
                    record.rmdir()
                else:
                    record.unlink(missing_ok=True)
                if damage == "directory":
                    record.mkdir()
                else:
                    record.write_text("{", encoding="utf-8")
                with self.assertRaises((OSError, ValueError)):
                    confirmed_crossword_record(
                        self.out_dir, "2026-09-18", self.out_dir / NEXT_DIRNAME
                    )

    def test_an_unreadable_record_in_next_counts_as_missing_history(self):
        self.published(dict(reference_date="2026-09-17", ahead=True))
        (self.out_dir / NEXT_DIRNAME / "crossword-publication.2026-09-18.json").write_text("{")
        with redirect_stderr(io.StringIO()):
            result = run_daily_puzzles(
                database=self.db_path, output_dir=self.out_dir, reference_date="2026-09-19"
            )
        self.assertEqual(result["crossword_skipped"]["reason"], MISSING_CROSSWORD_HISTORY)
        self.assertFalse((self.out_dir / "crossword-publication.2026-09-18.json").exists())

    def test_kept_board_the_database_no_longer_supports_is_not_an_ambiguity(self):
        self.published(dict(reference_date="2026-09-18"))
        conn = sqlite3.connect(self.db_path)
        # Q101 drops from 4 members to 3, so the published members_4 category
        # keeps 3 of its 4 items and no partition fits the board any more.
        conn.execute("UPDATE facts SET status = 'rejected' WHERE statement_id = 'stmt-mem-101-0'")
        conn.commit()
        conn.close()
        from kpop_scraping import connections_generator

        real_count = connections_generator.count_valid_partitions
        counts: list[int] = []

        def recording_count(*args, **kwargs):
            counts.append(real_count(*args, **kwargs))
            return counts[-1]

        with patch.object(connections_generator, "count_valid_partitions", recording_count):
            kept = run_daily_puzzles(
                database=self.db_path, output_dir=self.out_dir, reference_date="2026-09-18"
            )
        self.assertEqual(counts, [0])
        self.assertEqual(kept["connections_partition"], {"checked": True, "reason": None})

    def test_without_a_database_the_check_is_recorded_as_not_run(self):
        self.published(dict(reference_date="2026-09-18"))
        self.make_ambiguous(self.out_dir)
        err = io.StringIO()
        with redirect_stderr(err):
            kept = keep_or_promote_day(self.out_dir, "2026-09-18")
        self.assertTrue(kept["already_published"])
        self.assertEqual(kept["connections_partition"], {"checked": False, "reason": "no database"})
        self.assertIn("connections partition uniqueness not checked", err.getvalue())


class WordSearchThemeFallbackRunnerTests(unittest.TestCase):
    """The daily batch must publish when the drawn word search theme cannot be placed."""

    START = date(2026, 9, 18)

    @classmethod
    def setUpClass(cls):
        # Imported here: both modules build their own fixture databases.
        from tests.test_word_search_generator import add_jellyfish_theme, add_star_empire_theme

        cls.temp_dir = tempfile.TemporaryDirectory()
        cls.db_path = Path(cls.temp_dir.name) / "kpop.db"
        conn = build_test_database(cls.db_path)
        add_jellyfish_theme(conn)
        add_star_empire_theme(conn)
        conn.commit()
        conn.close()
        cls.fallback_day = cls._first_day(cls.db_path, 0, falls_back=True)
        cls.passing_day = cls._first_day(cls.db_path, 0, falls_back=False)

    @classmethod
    def tearDownClass(cls):
        cls.temp_dir.cleanup()

    @staticmethod
    def _first_day(db_path: Path, offset: int, falls_back: bool) -> date:
        """First date whose word search draw, ``offset`` days later, does (not) need a fallback."""
        from datetime import timedelta

        from kpop_scraping.word_search_generator import generate_word_search_puzzle_with_fallback

        conn = sqlite3.connect(str(db_path))
        conn.row_factory = sqlite3.Row
        try:
            for days in range(120):
                day = WordSearchThemeFallbackRunnerTests.START + timedelta(days=days)
                probed = day + timedelta(days=offset)
                _puzzle, fallback = generate_word_search_puzzle_with_fallback(
                    conn, f"kpop-word-search-daily-{probed.isoformat()}", probed
                )
                if (fallback is not None) == falls_back:
                    return day
        finally:
            conn.close()
        raise AssertionError(f"no date in 120 days with falls_back={falls_back}")

    def setUp(self):
        self.out_dir = Path(tempfile.mkdtemp(dir=self.temp_dir.name))
        # The runner logs every replaced theme to stderr; keep the test output readable.
        self.enterContext(redirect_stderr(io.StringIO()))

    def test_day_whose_theme_cannot_be_placed_publishes_another_theme(self):
        iso = self.fallback_day.isoformat()
        stderr = io.StringIO()
        with redirect_stderr(stderr):
            result = run_daily_puzzles(database=self.db_path, output_dir=self.out_dir, reference_date=iso)

        fallback = result["word_search_fallback"]
        self.assertIn(fallback["requested_theme_id"], {"label_q16180845", "label_q3206859"})
        self.assertNotEqual(fallback["used_theme_id"], fallback["requested_theme_id"])
        self.assertIn(f"Word search theme {fallback['requested_theme_id']} could not be placed for {iso}", stderr.getvalue())
        self.assertIn("word-search.daily.json", result["published_files"])
        word_search = json.loads((self.out_dir / "word-search.daily.json").read_text(encoding="utf-8"))
        validate_word_search_puzzle(word_search)
        self.assertEqual(word_search["reference_date"], iso)
        self.assertEqual(word_search["puzzle_id"], result["word_search_id"])
        verify_artifacts(self.out_dir, require_grid=False, require_code_groups=False)

    def test_days_that_already_passed_report_no_fallback(self):
        result = run_daily_puzzles(
            database=self.db_path, output_dir=self.out_dir, reference_date=self.passing_day.isoformat()
        )
        self.assertIsNone(result["word_search_fallback"])

    def test_ahead_publishes_the_replaced_next_day_and_a_later_run_promotes_it(self):
        from datetime import timedelta

        reuse_quiz(self)
        next_day = self._first_day(self.db_path, 1, falls_back=True)
        today = next_day.isoformat()
        tomorrow = (next_day + timedelta(days=1)).isoformat()
        after = (next_day + timedelta(days=2)).isoformat()
        result = run_daily_puzzles(
            database=self.db_path, output_dir=self.out_dir, reference_date=today, ahead=True
        )

        self.assertEqual(result["next"]["reference_date"], tomorrow)
        self.assertIsNotNone(result["next"]["word_search_fallback"])
        next_ws = json.loads((self.out_dir / NEXT_DIRNAME / "word-search.daily.json").read_text(encoding="utf-8"))
        validate_word_search_puzzle(next_ws)
        self.assertEqual(next_ws["reference_date"], tomorrow)
        ahead_bytes = (self.out_dir / NEXT_DIRNAME / "word-search.daily.json").read_bytes()

        promoted = run_daily_puzzles(
            database=self.db_path, output_dir=self.out_dir, reference_date=tomorrow, ahead=True
        )
        self.assertTrue(promoted["promoted_from_next"])
        self.assertEqual((self.out_dir / "word-search.daily.json").read_bytes(), ahead_bytes)
        self.assertEqual(promoted["word_search_id"], next_ws["puzzle_id"])
        self.assertEqual(promoted["next"]["reference_date"], after)
        verify_artifacts(self.out_dir, require_grid=False, require_code_groups=False)
        verify_artifacts(self.out_dir / NEXT_DIRNAME, require_grid=False, require_code_groups=False)

    def test_regenerating_a_replaced_day_is_byte_identical(self):
        iso = self.fallback_day.isoformat()
        first_dir, second_dir = self.out_dir / "first", self.out_dir / "second"
        run_daily_puzzles(database=self.db_path, output_dir=first_dir, reference_date=iso)
        run_daily_puzzles(database=self.db_path, output_dir=second_dir, reference_date=iso)
        self.assertEqual(
            (first_dir / "word-search.daily.json").read_bytes(),
            (second_dir / "word-search.daily.json").read_bytes(),
        )

    def test_cli_warns_in_github_actions_when_the_theme_is_replaced(self):
        stdout, stderr = io.StringIO(), io.StringIO()
        with patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}), redirect_stdout(stdout), redirect_stderr(stderr):
            code = daily_puzzles_cli.main([
                "--database", str(self.db_path),
                "--output-dir", str(self.out_dir),
                "--date", self.fallback_day.isoformat(),
            ])
        self.assertEqual(code, 0)
        self.assertIn("::warning title=Word search theme replaced::Word search theme ", stdout.getvalue())
        self.assertIn("WARNING: Word search theme ", stderr.getvalue())

    def test_no_theme_can_be_placed_publishes_the_day_without_the_word_search(self):
        # The generator test covers a database whose every theme is
        # unplaceable; here the budget is exhausted for all of this
        # database's themes so the runner's failure path is exercised.
        # Before the partial publish policy this failed the whole run.
        out = self.out_dir / "published"
        reuse_quiz(self)
        stderr = io.StringIO()
        with patch("kpop_scraping.word_search_generator._place_theme", return_value=None), redirect_stderr(stderr), redirect_stdout(io.StringIO()):
            code = daily_puzzles_cli.main([
                "--database", str(self.db_path), "--output-dir", str(out), "--date", "2026-09-18", "--ahead",
            ])
        self.assertEqual(code, 0)
        self.assertIn("Failed to place word search grid for theme", stderr.getvalue())
        self.assertRegex(stderr.getvalue(), r"none of the \d+ candidate themes could be placed")
        for directory in (out, out / "next"):
            self.assertFalse((directory / "word-search.daily.json").exists())
            self.assertTrue((directory / "connections.daily.json").is_file())
            omitted = json.loads((directory / "daily-set.json").read_text())["omitted"]
            self.assertEqual(omitted["word-search"], "generation failed (ValueError)")
            verify_artifacts(directory, require_grid=False, require_word_search=True)
            # Without the record, a caller that requires the word search
            # refuses the day.
            (directory / "daily-set.json").unlink()
            with self.assertRaisesRegex(ValueError, "missing required word-search artifact"):
                verify_artifacts(directory, require_grid=False, require_word_search=True)

    def test_failed_next_day_leaves_the_published_pair_untouched(self):
        from datetime import timedelta

        today = self.START.isoformat()
        reuse_quiz(self)
        published_set(self.out_dir, self.db_path, dict(reference_date=today, ahead=True))
        before = {
            path.relative_to(self.out_dir).as_posix(): path.read_bytes()
            for path in sorted(self.out_dir.rglob("*.json"))
        }
        tomorrow = (self.START + timedelta(days=1)).isoformat()
        day_after = (self.START + timedelta(days=2)).isoformat()
        original = generate_daily_puzzles

        def failing_word_search_for_day_after(connection, reference_date=None, **kwargs):
            if reference_date == day_after:
                raise ValueError("Failed to place word search grid for theme x within budget")
            return original(connection, reference_date=reference_date, **kwargs)

        with patch(
            "kpop_scraping.daily_puzzles_runner.generate_daily_puzzles",
            side_effect=failing_word_search_for_day_after,
        ):
            with redirect_stderr(io.StringIO()):
                result = run_daily_puzzles(
                    database=self.db_path, output_dir=self.out_dir, reference_date=tomorrow, ahead=True
                )

        # A failure of the next day no longer fails the run: the day is the
        # promoted set, the result says why next/ was not built, the stale
        # next/ was not touched and nothing half-written was left behind.
        self.assertTrue(result["promoted_from_next"])
        self.assertEqual(result["next_skipped"]["reference_date"], day_after)
        self.assertIn("Failed to place word search grid", result["next_skipped"]["error"])
        self.assertFalse(list(self.out_dir.rglob("*.tmp")))
        after = {
            path.relative_to(self.out_dir).as_posix(): path.read_bytes()
            for path in sorted(self.out_dir.rglob("*.json"))
            if path.relative_to(self.out_dir).parts[0] == NEXT_DIRNAME
        }
        self.assertEqual(after, {k: v for k, v in before.items() if k.startswith(f"{NEXT_DIRNAME}/")})
        verify_artifacts(self.out_dir, require_grid=False, require_code_groups=False)
        verify_artifacts(self.out_dir / NEXT_DIRNAME, require_grid=False, require_code_groups=False)


def record_fact_runs(db_path: Path, *runs: tuple[str, str | None]) -> None:
    """Add fact runs, as (status, evidence rules version), to a test database."""
    with sqlite3.connect(db_path) as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS fact_runs (
                id INTEGER PRIMARY KEY, status TEXT NOT NULL, completed_at TEXT,
                evidence_rules_version TEXT
            )
            """
        )
        for index, (status, version) in enumerate(runs, start=1):
            conn.execute(
                "INSERT INTO fact_runs(status, completed_at, evidence_rules_version) VALUES (?, ?, ?)",
                (status, f"2026-11-{index:02d}T00:00:00+00:00", version),
            )
    conn.close()


class EvidenceRulesVersionTests(unittest.TestCase):
    """The run reports which evidence rules decided the facts it published."""

    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "kpop.db"
        build_test_database(self.db_path).close()
        self.out_dir = Path(self.temp_dir.name) / "public_data"

    def tearDown(self):
        self.temp_dir.cleanup()

    def _versions(self):
        with sqlite3.connect(self.db_path) as conn:
            versions = evidence_rules_versions(conn)
        conn.close()
        return versions

    def test_reads_the_last_completed_fact_run(self):
        record_fact_runs(
            self.db_path,
            ("completed", "text-evidence-v7"),
            ("completed", "text-evidence-v8"),
            ("failed", EVIDENCE_RULES_VERSION),
            ("running", EVIDENCE_RULES_VERSION),
        )
        self.assertEqual(
            self._versions(), {"code": EVIDENCE_RULES_VERSION, "database": "text-evidence-v8"}
        )

    def test_unknown_when_the_database_predates_the_record(self):
        # build_test_database has no fact_runs table at all.
        self.assertEqual(self._versions(), {"code": EVIDENCE_RULES_VERSION, "database": None})
        with sqlite3.connect(self.db_path) as conn:
            conn.execute("CREATE TABLE fact_runs (id INTEGER PRIMARY KEY, status TEXT, completed_at TEXT)")
            conn.execute("INSERT INTO fact_runs(status, completed_at) VALUES ('completed', 't')")
        conn.close()
        self.assertIsNone(self._versions()["database"])

    def _cli(self, *extra):
        stdout, stderr = io.StringIO(), io.StringIO()
        argv = ["--database", str(self.db_path), "--output-dir", str(self.out_dir), "--date", "2026-09-18", *extra]
        with patch.dict(os.environ, {"GITHUB_ACTIONS": "true"}), redirect_stdout(stdout), redirect_stderr(stderr):
            code = daily_puzzles_cli.main(argv)
        self.assertEqual(code, 0, stderr.getvalue())
        return stdout.getvalue(), stderr.getvalue()

    def test_database_from_older_rules_warns_with_both_versions(self):
        record_fact_runs(self.db_path, ("completed", "text-evidence-v8"))
        result = run_daily_puzzles(
            database=self.db_path, output_dir=self.out_dir, reference_date="2026-09-18", dry_run=True
        )
        self.assertEqual(
            result["evidence_rules"], {"code": EVIDENCE_RULES_VERSION, "database": "text-evidence-v8"}
        )
        stdout, stderr = self._cli("--dry-run")
        message = (
            "Facts in the database were decided by evidence rules text-evidence-v8; "
            f"the code has {EVIDENCE_RULES_VERSION}"
        )
        self.assertIn(f"Evidence rules: database text-evidence-v8, code {EVIDENCE_RULES_VERSION}", stdout)
        self.assertIn(f"::warning title=Evidence rules differ::{message}", stdout)
        self.assertIn(f"WARNING: {message}", stderr)

    def test_database_from_the_same_rules_does_not_warn(self):
        record_fact_runs(self.db_path, ("completed", EVIDENCE_RULES_VERSION))
        stdout, stderr = self._cli("--dry-run")
        self.assertIn(
            f"Evidence rules: database {EVIDENCE_RULES_VERSION}, code {EVIDENCE_RULES_VERSION}", stdout
        )
        self.assertNotIn("Evidence rules differ", stdout)
        self.assertNotIn("evidence rules", stderr)

    def test_database_without_a_recorded_version_warns(self):
        stdout, _ = self._cli("--dry-run")
        self.assertIn(
            "::warning title=Evidence rules differ::The last completed fact run in the database "
            f"recorded no evidence rules version; the code has {EVIDENCE_RULES_VERSION}",
            stdout,
        )


if __name__ == "__main__":
    unittest.main()
