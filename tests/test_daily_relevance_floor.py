from __future__ import annotations

import logging
import sqlite3
import unittest
from datetime import date
from unittest.mock import patch

from kpop_scraping.code_groups_cli import generate as generate_code_groups
from kpop_scraping.grid_generator import (
    cells_meet_high_relevance,
    generate_intersection_grid,
)
from kpop_scraping.group_relevance_scoring import (
    ASSISTED_MIN_SCORE,
    DAILY_TARGET_MIN_SCORE,
    RELEVANCE_FALLBACK_LOG,
)
from kpop_scraping.name_guess_generator import generate_name_guess_puzzle
from kpop_scraping.timeline_generator import generate_timeline_puzzle

from tests.test_daily_puzzles_runner import build_test_database
from tests.test_grid_generator import build_grid_test_database
from tests.test_name_guess_generator import build_name_guess_test_database


class NameGuessRelevanceFloorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.conn = build_name_guess_test_database()
        self.ref_date = date(2026, 9, 18)

    def tearDown(self) -> None:
        self.conn.close()

    def test_prefers_target_above_floor_when_available(self) -> None:
        scores = {
            "Q21480414": DAILY_TARGET_MIN_SCORE,
            "Q10000001": 100,
            "Q10000002": 200,
            "Q10000003": 300,
            "Q10000004": 400,
            "Q10000005": 500,
            "Q10000006": 600,
        }
        with patch(
            "kpop_scraping.name_guess_generator.load_daily_relevance_scores",
            return_value=scores,
        ):
            puzzle = generate_name_guess_puzzle(
                self.conn,
                seed="floor-prefers-twice",
                reference_date=self.ref_date,
                word_length=5,
            )
        self.assertEqual(puzzle["target"]["id"], "Q21480414")
        self.assertEqual(puzzle["target"]["normalized_name"], "TWICE")

    def test_fallback_when_no_target_meets_floor(self) -> None:
        scores = {
            "Q21480414": 10,
            "Q10000001": 20,
            "Q10000002": 30,
            "Q10000003": 40,
            "Q10000004": 50,
            "Q10000005": 60,
            "Q10000006": 70,
        }
        with patch(
            "kpop_scraping.name_guess_generator.load_daily_relevance_scores",
            return_value=scores,
        ):
            with self.assertLogs("kpop_scraping.daily_relevance", level=logging.INFO) as logs:
                puzzle = generate_name_guess_puzzle(
                    self.conn,
                    seed="floor-fallback-name",
                    reference_date=self.ref_date,
                    word_length=5,
                )
        self.assertIn(puzzle["target"]["id"], scores)
        self.assertTrue(
            any(RELEVANCE_FALLBACK_LOG.split("%")[0] in message for message in logs.output)
        )
        self.assertTrue(any("name-guess" in message for message in logs.output))


class CodeGroupsRelevanceFloorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.conn = sqlite3.connect(":memory:")
        self.conn.executescript(
            """
            CREATE TABLE source_pages(id INTEGER, wikidata_id TEXT, title TEXT);
            CREATE TABLE catalog_entries(
                source_page_id INTEGER, analyzed_wikidata_id TEXT, state TEXT, type_check_id INTEGER
            );
            CREATE TABLE wikidata_type_checks(
                id INTEGER, wikidata_id TEXT, external_revision_id INTEGER, instance_of_json TEXT
            );
            """
        )
        for i in range(1, 9):
            self.conn.execute(
                "INSERT INTO source_pages VALUES (?, ?, ?)", (i, f"Q{i}", f"Group {i}")
            )
            self.conn.execute(
                "INSERT INTO catalog_entries VALUES (?, ?, ?, ?)",
                (i, f"Q{i}", "accepted" if i < 8 else "rejected", i),
            )
            self.conn.execute(
                "INSERT INTO wikidata_type_checks VALUES (?, ?, ?, ?)",
                (i, f"Q{i}", 100 + i, '["Q215380"]'),
            )
        self.conn.commit()

    def tearDown(self) -> None:
        self.conn.close()

    def test_prefers_groups_above_floor(self) -> None:
        scores = {f"Q{i}": DAILY_TARGET_MIN_SCORE + i for i in range(1, 7)}
        scores["Q7"] = 10
        with patch(
            "kpop_scraping.code_groups_cli.load_daily_relevance_scores",
            return_value=scores,
        ):
            puzzle = generate_code_groups(self.conn, "floor-code", date(2026, 10, 12))
        symbol_ids = {symbol["qid"] for symbol in puzzle["symbols"]}
        self.assertEqual(symbol_ids, {f"Q{i}" for i in range(1, 7)})
        self.assertNotIn("Q7", symbol_ids)

    def test_fallback_when_fewer_than_six_meet_floor(self) -> None:
        scores = {f"Q{i}": 10 for i in range(1, 8)}
        scores["Q1"] = DAILY_TARGET_MIN_SCORE
        scores["Q2"] = DAILY_TARGET_MIN_SCORE
        with patch(
            "kpop_scraping.code_groups_cli.load_daily_relevance_scores",
            return_value=scores,
        ):
            with self.assertLogs("kpop_scraping.daily_relevance", level=logging.INFO) as logs:
                puzzle = generate_code_groups(self.conn, "floor-code-fb", date(2026, 10, 12))
        self.assertEqual(len(puzzle["symbols"]), 6)
        self.assertTrue(any("code-groups" in message for message in logs.output))


class GridRelevanceFloorTests(unittest.TestCase):
    def setUp(self) -> None:
        self.conn = build_grid_test_database()

    def tearDown(self) -> None:
        self.conn.close()

    def test_cells_meet_high_relevance_predicate(self) -> None:
        cells = {(r, c): [f"Q{r}{c}"] for r in range(3) for c in range(3)}
        high_ids = frozenset(f"Q{r}{c}" for r in range(3) for c in range(3))
        self.assertTrue(cells_meet_high_relevance(cells, high_ids))
        self.assertFalse(cells_meet_high_relevance(cells, frozenset({"Q00", "Q01"})))
        self.assertTrue(cells_meet_high_relevance(cells, None))

    def test_selected_board_has_high_relevance_answer_per_cell(self) -> None:
        baseline = generate_intersection_grid(self.conn, seed="grid-floor-seed")
        all_ids = {group["id"] for group in baseline["candidate_pool"]}
        for cell in baseline["cells"]:
            all_ids.update(cell["valid_entity_ids"])
        high = {
            cell["valid_entity_ids"][0]: ASSISTED_MIN_SCORE
            for cell in baseline["cells"]
            if cell["valid_entity_ids"]
        }
        scores = {qid: 10 for qid in all_ids}
        scores.update(high)
        with patch(
            "kpop_scraping.grid_generator.load_daily_relevance_scores",
            return_value=scores,
        ):
            grid = generate_intersection_grid(self.conn, seed="grid-floor-seed")
        cells = {
            (cell["row_index"], cell["col_index"]): cell["valid_entity_ids"]
            for cell in grid["cells"]
        }
        self.assertTrue(cells_meet_high_relevance(cells, frozenset(high)))

    def test_fallback_when_no_board_meets_high_relevance(self) -> None:
        baseline = generate_intersection_grid(self.conn, seed="grid-floor-fallback")
        all_ids = {
            qid
            for cell in baseline["cells"]
            for qid in cell["valid_entity_ids"]
        }
        for group in baseline["candidate_pool"]:
            all_ids.add(group["id"])
        scores = {qid: 1 for qid in all_ids}
        with patch(
            "kpop_scraping.grid_generator.load_daily_relevance_scores",
            return_value=scores,
        ):
            with self.assertLogs("kpop_scraping.daily_relevance", level=logging.INFO) as logs:
                grid = generate_intersection_grid(self.conn, seed="grid-floor-fallback")
        self.assertEqual(grid["grid_id"], baseline["grid_id"])
        self.assertTrue(any("grid" in message for message in logs.output))


class TimelineRelevanceFloorTests(unittest.TestCase):
    def setUp(self) -> None:
        import tempfile
        from pathlib import Path

        self.temp_dir = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp_dir.name) / "kpop.db"
        build_test_database(self.db_path).close()
        self.conn = sqlite3.connect(f"file:{self.db_path}?mode=ro", uri=True)
        self.conn.row_factory = sqlite3.Row

    def tearDown(self) -> None:
        self.conn.close()
        self.temp_dir.cleanup()

    def test_prefers_events_above_floor(self) -> None:
        from kpop_scraping.daily_relevance import (
            daily_target_ids,
            group_scores_for_people,
        )
        from kpop_scraping.group_relevance_scoring import meets_relevance_floor
        from kpop_scraping.quiz_repository import _load_entities, _load_facts
        from kpop_scraping.timeline_generator import (
            _build_birth_candidates,
            _build_formation_candidates,
            _build_release_candidates,
        )

        entities = _load_entities(self.conn)
        facts, _ = _load_facts(self.conn, entities)
        pools = (
            _build_formation_candidates(facts)
            + _build_birth_candidates(facts)
            + _build_release_candidates(facts)
        )
        by_year: dict[int, list[str]] = {}
        for event in pools:
            by_year.setdefault(event.year, []).append(event.entity_id)
        if len(by_year) < 5:
            self.skipTest("fixture lacks five event years")
        scores = {event.entity_id: 10 for event in pools}
        for entity in entities.values():
            if entity.entity_type == "group":
                scores.setdefault(entity.wikidata_id, 10)
        for ids in by_year.values():
            scores[ids[0]] = DAILY_TARGET_MIN_SCORE
        allowed = set(daily_target_ids(scores))
        for person_id, score in group_scores_for_people(facts, scores).items():
            if meets_relevance_floor(score, DAILY_TARGET_MIN_SCORE):
                allowed.add(person_id)
        with patch(
            "kpop_scraping.timeline_generator.load_daily_relevance_scores",
            return_value=scores,
        ):
            puzzle = generate_timeline_puzzle(
                self.conn,
                reference_date=date(2026, 9, 18),
                seed="kpop-timeline-daily-2026-09-18-floor",
            )
        for event in puzzle["events"]:
            self.assertIn(event["entity_id"], allowed)

    def test_fallback_when_floor_blocks_selection(self) -> None:
        from kpop_scraping.quiz_repository import _load_entities, _load_facts
        from kpop_scraping.timeline_generator import (
            _build_birth_candidates,
            _build_formation_candidates,
            _build_release_candidates,
        )

        entities = _load_entities(self.conn)
        facts, _ = _load_facts(self.conn, entities)
        pool = (
            _build_formation_candidates(facts)
            + _build_birth_candidates(facts)
            + _build_release_candidates(facts)
        )
        scores = {event.entity_id: 1 for event in pool}
        with patch(
            "kpop_scraping.timeline_generator.load_daily_relevance_scores",
            return_value=scores,
        ):
            with self.assertLogs("kpop_scraping.daily_relevance", level=logging.INFO) as logs:
                puzzle = generate_timeline_puzzle(
                    self.conn, reference_date=date(2026, 9, 18), seed="timeline-fb"
                )
        self.assertEqual(len(puzzle["events"]), 5)
        self.assertTrue(any("timeline" in message for message in logs.output))

    def test_timeline_releases_inherit_performer_relevance(self) -> None:
        from kpop_scraping.quiz_models import Entity, Fact
        from kpop_scraping.timeline_generator import _high_timeline_entity_ids

        high_group = Entity("Q100", "group", "Top", {"en": "Top"})
        low_group = Entity("Q200", "group", "Obscure", {"en": "Obscure"})
        top_album = Entity("Q300", "album", "Hit Album", {"en": "Hit Album"})
        low_album = Entity("Q400", "album", "Rare Album", {"en": "Rare Album"})
        facts = [
            Fact("s1", top_album, "performed_by", high_group, None, None, None, None, None, None, (), ()),
            Fact("s2", low_album, "performed_by", low_group, None, None, None, None, None, None, (), ()),
        ]
        allowed = _high_timeline_entity_ids(
            facts, {"Q100": DAILY_TARGET_MIN_SCORE, "Q200": 100}
        )
        self.assertIn("Q300", allowed)
        self.assertNotIn("Q400", allowed)


class StrandsRelevanceFloorUnitTests(unittest.TestCase):
    def test_theme_meets_daily_floor_roster_and_decade(self) -> None:
        from kpop_scraping.strands_generator import StrandsTheme, StrandsWord, theme_meets_daily_floor

        words = tuple(
            StrandsWord(
                word=f"W{i}{i}{i}",
                labels={"pt-BR": f"W{i}", "en": f"W{i}"},
                entity_id=f"Q{i + 1}",
            )
            for i in range(5)
        )
        roster = StrandsTheme(
            theme_id="has_member:Q1",
            category="has_member",
            target_id="Q1",
            theme={"pt-BR": "G", "en": "G"},
            theme_description=None,
            spangram=StrandsWord(word="GROUP", labels={"pt-BR": "G", "en": "G"}, entity_id="Q1"),
            spangram_kind="entity",
            words=words,
            discarded=(),
        )
        decade = StrandsTheme(
            theme_id="formed_on:2010",
            category="formed_on",
            target_id="2010",
            theme={"pt-BR": "2010", "en": "2010"},
            theme_description=None,
            spangram=StrandsWord(word="ANOSDOISMILEDEZ", labels={"pt-BR": "2010", "en": "2010"}),
            spangram_kind="theme",
            words=words,
            discarded=(),
        )
        high = frozenset({"Q1", "Q2", "Q3", "Q4", "Q5", "Q6"})
        self.assertTrue(theme_meets_daily_floor(roster, high))
        self.assertFalse(theme_meets_daily_floor(roster, frozenset({"Q9"})))
        self.assertTrue(theme_meets_daily_floor(decade, high))
        self.assertFalse(theme_meets_daily_floor(decade, frozenset({"Q2"})))
        self.assertFalse(theme_meets_daily_floor(decade, high, rows=9, cols=9))
        feasible_words = tuple(
            StrandsWord(
                word=f"GROUP{chr(65 + i)}A",
                labels={"pt-BR": f"G{i}", "en": f"G{i}"},
                entity_id=f"Q{i + 1}",
            )
            for i in range(6)
        )
        feasible_decade = StrandsTheme(
            theme_id="formed_on:2010",
            category="formed_on",
            target_id="2010",
            theme={"pt-BR": "2010", "en": "2010"},
            theme_description=None,
            spangram=StrandsWord(word="DECADES", labels={"pt-BR": "2010", "en": "2010"}),
            spangram_kind="theme",
            words=feasible_words,
            discarded=(),
        )
        self.assertTrue(theme_meets_daily_floor(feasible_decade, high, rows=7, cols=7))


class DailyRelevanceHelpersTests(unittest.TestCase):
    def test_prefer_floor_logs_only_on_fallback(self) -> None:
        from kpop_scraping.daily_relevance import prefer_floor

        chosen, fell = prefer_floor(["a"], ["b"], game="x", detail="unused")
        self.assertEqual(chosen, ["a"])
        self.assertFalse(fell)
        with self.assertLogs("kpop_scraping.daily_relevance", level=logging.INFO) as logs:
            chosen, fell = prefer_floor([], ["b"], game="x", detail="empty preferred")
        self.assertEqual(chosen, ["b"])
        self.assertTrue(fell)
        self.assertTrue(any("empty preferred" in message for message in logs.output))


if __name__ == "__main__":
    unittest.main()
