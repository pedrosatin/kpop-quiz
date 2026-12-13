from __future__ import annotations

import json
import sqlite3
import tempfile
import unittest
from datetime import date
from pathlib import Path
from unittest.mock import patch

from kpop_scraping import stage_names
from kpop_scraping.name_guess_generator import generate_name_guess_puzzle
from kpop_scraping.name_guess_schema import validate_name_guess_puzzle
from kpop_scraping.quiz_generator import generate_dataset
from kpop_scraping.quiz_models import Entity, Evidence, Fact
from kpop_scraping.quiz_repository import _dataset_version, _load_entities
from kpop_scraping.quiz_schema import validate_dataset
from kpop_scraping.stage_names import (
    load_stage_names,
    stage_name_from_lead,
    with_stage_names,
)
from kpop_scraping.storage import Repository
from kpop_scraping.strands_generator import generate_strands_puzzle
from kpop_scraping.timeline_generator import _build_birth_candidates
from kpop_scraping.word_search_generator import generate_word_search_puzzle
from tests.test_quiz_generator import build_quiz_database
from tests.test_strands_generator import ROSTER_THEME_ID, build_strands_test_database
from tests.test_word_search_generator import (
    BTS_MEMBERS,
    BTS_QID,
    add_member_roster,
    build_word_search_test_database,
)

CHANYEOL_LEAD = (
    "Park Chan-yeol (Korean: 박찬열; born November 27, 1992), better known mononymously as "
    "Chanyeol, is a South Korean rapper, singer, songwriter, producer, and actor."
)
JIN_LEAD = (
    "Kim Seok-jin (Korean: 김석진; born December 4, 1992), known mononymously as Jin, "
    "is a South Korean singer and songwriter."
)


def word_search_with_bts() -> sqlite3.Connection:
    connection = build_word_search_test_database()
    add_member_roster(connection, BTS_QID, "BTS", {"en": "BTS", "pt": "BTS"}, BTS_MEMBERS)
    connection.commit()
    return connection


def single_person_database(qid: str, canonical: str) -> sqlite3.Connection:
    connection = sqlite3.connect(":memory:")
    connection.row_factory = sqlite3.Row
    connection.executescript(
        """
        CREATE TABLE entities (id INTEGER PRIMARY KEY, wikidata_id TEXT NOT NULL UNIQUE,
            entity_type TEXT NOT NULL, canonical_name TEXT NOT NULL);
        CREATE TABLE entity_aliases (entity_id INTEGER, language TEXT, name TEXT,
            alias_type TEXT);
        CREATE TABLE facts (
            id INTEGER PRIMARY KEY, statement_id TEXT NOT NULL UNIQUE,
            subject_entity_id INTEGER NOT NULL, predicate TEXT NOT NULL, property_id TEXT,
            rank TEXT, value_wikidata_id TEXT, value_entity_id INTEGER, value_time TEXT,
            value_precision INTEGER, valid_from TEXT, valid_from_precision INTEGER,
            valid_to TEXT, valid_to_precision INTEGER, qualifiers_json TEXT,
            references_json TEXT, status TEXT NOT NULL, status_reason TEXT,
            quality_flags_json TEXT, extractor_version TEXT);
        CREATE TABLE fact_evidence (fact_id INTEGER, evidence_type TEXT, source_key TEXT,
            locator TEXT, reference_hash TEXT, snippet TEXT, wikidata_snapshot_id INTEGER,
            source_revision_id INTEGER);
        CREATE TABLE wikidata_entity_snapshots (id INTEGER PRIMARY KEY, wikidata_id TEXT,
            external_revision_id INTEGER);
        CREATE TABLE source_revisions (id INTEGER PRIMARY KEY, source_page_id INTEGER,
            external_revision_id INTEGER);
        CREATE TABLE source_pages (id INTEGER PRIMARY KEY, provider TEXT, language TEXT,
            external_page_id INTEGER);
        """
    )
    connection.execute("INSERT INTO wikidata_entity_snapshots VALUES (1, 'QSOURCE', 1001)")
    connection.execute(
        "INSERT INTO entities(id, wikidata_id, entity_type, canonical_name) "
        "VALUES (1, ?, 'person', ?)",
        (qid, canonical),
    )
    connection.execute("INSERT INTO entity_aliases VALUES (1, 'en', ?, 'label')", (canonical,))
    connection.execute(
        "INSERT INTO facts(id, statement_id, subject_entity_id, predicate, property_id, rank, "
        "value_time, value_precision, status, quality_flags_json) VALUES "
        "(1, 'stmt-born', 1, 'born_on', 'P569', 'normal', '1995-01-03', 11, 'accepted', '[]')"
    )
    connection.execute(
        "INSERT INTO fact_evidence(fact_id, evidence_type, source_key, locator, "
        "wikidata_snapshot_id) VALUES (1, 'wikidata_reference', 'wikidata', 'claims/P569', 1)"
    )
    connection.commit()
    return connection


def confirm(*names: str) -> dict[str, str]:
    return {name: f"wikidata:Q1:revid=1#aliases.en:{name}" for name in names}


class StageNameRuleTests(unittest.TestCase):
    def test_chanyeol_is_taken_from_the_lead_and_never_from_the_pseudonym(self) -> None:
        stage = stage_name_from_lead(
            CHANYEOL_LEAD, confirm("Loey", "Park Chanyeol", "Chanyeol"), "Park Chan-yeol"
        )
        self.assertIsNotNone(stage)
        self.assertEqual(stage.name, "Chanyeol")
        self.assertEqual(CHANYEOL_LEAD[stage.start : stage.end], "Chanyeol")

    def test_pseudonym_without_a_lead_that_presents_it_proves_nothing(self) -> None:
        cases = (
            ("Bang Yong-guk (Korean: 방용국; born March 31, 1990) is a South Korean rapper.",
             ("Bang",), "Bang Yong-guk"),
            ("Shin Hye-sung (Korean: 신혜성; born November 27, 1979) is a South Korean singer.",
             ("Steve Jung",), "Shin Hye-sung"),
            ("Park Chan-yeol (born November 27, 1992) is a South Korean rapper.",
             ("Loey",), "Park Chan-yeol"),
        )
        for lead, names, current in cases:
            with self.subTest(current=current):
                self.assertIsNone(stage_name_from_lead(lead, confirm(*names), current))

    def test_yuta_keeps_the_professional_name_not_the_nickname(self) -> None:
        lead = (
            "Yuta Nakamoto (中本悠太, Nakamoto Yūta; born October 26, 1995), known professionally "
            "as Yuta (Korean: 유타, Japanese: ユウタ), is a Japanese singer-songwriter."
        )
        stage = stage_name_from_lead(lead, confirm("Red Angel", "Yuta"), "Yuta Nakamoto")
        self.assertEqual(stage.name, "Yuta")

    def test_current_stage_name_is_not_replaced(self) -> None:
        cases = (
            (("Seo Chang-bin (Korean: 서창빈; born August 11, 1999), known mononymously as "
             "Changbin, is a South Korean rapper."), ("Changbin", "SpearB"), "Changbin"),
            (("Han Ji-sung (Korean: 한지성; born September 14, 2000), known as Han, is a "
             "South Korean rapper."), ("Han", "J.One"), "Han"),
            (("Kim Hyun-ah (Korean: 김현아; born June 6, 1992), known professionally as Hyuna "
             "(stylized as HyunA), is a South Korean singer."), ("Hyuna", "Kim Hyun-a"), "Hyuna"),
            (("Kwon Ji-yong (Korean: 권지용; born August 18, 1988), best known as G-Dragon "
             "(지드래곤), is a South Korean rapper."), ("G-Dragon", "G-dragon"), "G-Dragon"),
            (("Roseanne Park (born 11 February 1997), known mononymously as Rosé (Korean: 로제), "
             "is a New Zealand and South Korean singer."), ("Rosé", "Rosie"), "ROSÉ"),
        )
        for lead, names, current in cases:
            with self.subTest(current=current):
                self.assertIsNone(stage_name_from_lead(lead, confirm(*names), current))

    def test_letters_with_diacritics_are_kept(self) -> None:
        lead = (
            "Roseanne Park (born 11 February 1997), known mononymously as Rosé (Korean: 로제), "
            "is a New Zealand and South Korean singer."
        )
        stage = stage_name_from_lead(lead, confirm("Rosé", "Rosie"), "Roseanne Park")
        self.assertEqual(stage.name, "Rosé")

    def test_d_o_keeps_the_final_period_and_is_never_cut(self) -> None:
        professional = (
            "Doh Kyung-soo (Korean: 도경수; born January 12, 1993), known professionally as "
            "D.O. (디오), is a South Korean singer."
        )
        self.assertEqual(
            stage_name_from_lead(professional, confirm("D.O."), "Doh Kyung-soo").name, "D.O."
        )
        self.assertIsNone(stage_name_from_lead(professional, confirm("D.O"), "Doh Kyung-soo"))

    def test_also_known_as_is_not_a_professional_name(self) -> None:
        lead = (
            "Doh Kyung-soo (Korean: 도경수; born January 12, 1993), also known as D.O. (디오), "
            "is a South Korean singer and actor."
        )
        self.assertIsNone(stage_name_from_lead(lead, confirm("D.O."), "Doh Kyung-soo"))

    def test_old_names_side_names_and_regional_names_are_refused(self) -> None:
        cases = (
            (("Kim Jae-joong (Korean: 김재중; born January 26, 1986), also known mononymously as "
             "Jaejoong in South Korea and Jejung/J-Jun (ジェジュン) in Japan, is a singer."),
             ("Jaejoong", "Hero Jaejoong"), "Kim Jae-joong"),
            (("Park Yoo-chun (born June 4, 1986), formerly known as Micky Yoochun and better "
             "known by the mononym Yoochun, is a Korean-American singer."),
             ("Micky Yoochun", "Yoochun"), "Park Yoo-chun"),
            (("Kang Eun-hye (Korean: 강은혜; born March 28, 1988), better known by her stage name "
             " Viki, or Baek Da-eun  is a South Korean singer."), ("Viki",), "Vicky"),
            (("Jung Whee-in (Korean: 정휘인; born April 17, 1995), known as Whee In or Wheein, "
             "is a South Korean singer."), ("Whee In", "Wheein"), "Jung Whee-in"),
            (("Kim Myung-soo (born March 13, 1992) is a South Korean singer known professionally "
             "as L."), ("L",), "Kim Myung-soo"),
        )
        for lead, names, current in cases:
            with self.subTest(current=current):
                self.assertIsNone(stage_name_from_lead(lead, confirm(*names), current))

    def test_romanizations_of_the_civil_name_are_refused(self) -> None:
        cases = (
            (("Doh Kyung-soo (born January 12, 1993), known professionally as Do Gyeongsu, "
             "is a singer."), ("Do Gyeongsu",), "Doh Kyung-soo"),
            (("Ock Joo-hyun (born March 20, 1980), known professionally as Ok Chuhyon, "
             "is a singer."), ("Ok Chuhyon",), "Ock Joo-hyun"),
            ("Jo A-ram (born 1989), known professionally as Jo Aram, is a singer.",
             ("Jo Aram",), "Jo A-ram"),
            ("Seo Kang-jun (born October 12, 1993), better known as Seo Kang-joon, is an actor.",
             ("Seo Kang-joon",), "Seo Kang-jun"),
        )
        for lead, names, current in cases:
            with self.subTest(current=current):
                self.assertIsNone(stage_name_from_lead(lead, confirm(*names), current))

    def test_professional_names_are_accepted_with_their_spelling(self) -> None:
        cases = (
            (("Choi Seung-cheol (Korean: 최승철; born 8 August 1995), known by his stage name "
             "S.Coups (에스쿱스), is a South Korean rapper."), ("S.Coups",), "Choi Seung-cheol",
             "S.Coups"),
            (("Kang Young-hyun (Korean: 강영현; born December 19, 1993), known professionally as "
             "Young K, is a South Korean musician."), ("Young K",), "Kang Young-hyun", "Young K"),
            (("Song Min-ho (Korean: 송민호; born March 30, 1993), better known by the stage name "
             "Mino, is a South Korean rapper."), ("Mino",), "Song Min-ho", "Mino"),
            (("Choi Hyo-jung (Korean: 최효정; born on July 28, 1994), better known mononymously as "
             "Hyojung is a South Korean singer."), ("Hyojung",), "Choi Hyo-jung", "Hyojung"),
        )
        for lead, names, current, expected in cases:
            with self.subTest(current=current):
                self.assertEqual(stage_name_from_lead(lead, confirm(*names), current).name, expected)

    def test_declared_stylization_is_the_spelling_shown(self) -> None:
        choa = (
            "Park Cho-a (Korean: 박초아; born March 6, 1990), known mononymously as Choa "
            "(stylized as ChoA), is a South Korean singer."
        )
        stage = stage_name_from_lead(choa, confirm("Choa"), "Park Cho-a")
        self.assertEqual(stage.name, "ChoA")
        self.assertEqual(choa[stage.start : stage.end], "ChoA")
        taeyong = (
            "Lee Tae-yong (Korean: 이태용; born July 1, 1995), known mononymously as Taeyong "
            "(stylized in all caps), is a South Korean rapper."
        )
        self.assertEqual(stage_name_from_lead(taeyong, confirm("Taeyong"), "Lee Tae-yong").name,
                         "TAEYONG")
        the8 = (
            "Xu Minghao (Chinese: 徐明浩; born November 7, 1997), known professionally as The8 "
            "(디에잇; also stylized as The 8), is a Chinese singer."
        )
        self.assertEqual(stage_name_from_lead(the8, confirm("The8"), "Xu Minghao").name, "The8")

    def test_parenthesis_with_an_alternative_or_a_date_refuses_the_name(self) -> None:
        for inside in (
            "or Jichu",
            "until 2016",
            "also Jichu",
            "2016–2020",
            "formerly Jichu",
            "aka Jichu",
            "Jisoo/Jichu",
            "지수, Jichu",
            "Korean: 지수; since 2016",
            '"Jichu"',
            "stylized as JICHU",
        ):
            lead = (
                f"Kim Ji-soo (born 1995), known professionally as Jisoo ({inside}), "
                "is a singer."
            )
            with self.subTest(inside=inside):
                self.assertIsNone(stage_name_from_lead(lead, confirm("Jisoo"), "Kim Ji-soo"))

    def test_parenthesis_with_a_transcription_keeps_the_name(self) -> None:
        for inside in (
            "지수",
            "Korean: 지수",
            "Korean: 지수; Japanese: ジス",
            "Korean: 쯔위, Korean pronunciation: [t͈ɕɯ.y]",
            '"Jisoo"',
        ):
            lead = (
                f"Kim Ji-soo (born 1995), known professionally as Jisoo ({inside}), "
                "is a singer."
            )
            with self.subTest(inside=inside):
                stage = stage_name_from_lead(lead, confirm("Jisoo"), "Kim Ji-soo")
                self.assertEqual(stage.name, "Jisoo")
                self.assertEqual(lead[stage.start : stage.end], "Jisoo")

    def test_name_must_be_a_confirmed_spelling(self) -> None:
        self.assertIsNone(stage_name_from_lead(CHANYEOL_LEAD, confirm("Loey"), "Park Chan-yeol"))
        self.assertIsNone(stage_name_from_lead(CHANYEOL_LEAD, confirm("chanyeol"), "Park Chan-yeol"))


def _columns(connection: sqlite3.Connection, table: str) -> set[str]:
    return {row[1] for row in connection.execute(f"PRAGMA table_info({table})")}


def add_stage_name_page(
    connection: sqlite3.Connection,
    qid: str,
    extract: str,
    title: str,
    aliases: tuple[str, ...] = (),
    page_id: int = 7001,
    revision: int = 9001,
    state: str = "accepted",
    page_revision: int | None = None,
) -> None:
    for table, column in (
        ("entity_aliases", "source_property"),
        ("entity_aliases", "snapshot_id"),
        ("source_pages", "title"),
        ("source_pages", "extract"),
        ("source_pages", "revision_id"),
        ("source_pages", "wikidata_id"),
    ):
        if column not in _columns(connection, table):
            connection.execute(f"ALTER TABLE {table} ADD COLUMN {column}")
    connection.execute("UPDATE entity_aliases SET snapshot_id = 1 WHERE snapshot_id IS NULL")
    connection.execute(
        "CREATE TABLE IF NOT EXISTS person_source_pages("
        "person_entity_id INTEGER, language TEXT, source_page_id INTEGER, "
        "source_revision_id INTEGER, state TEXT)"
    )
    entity_id = connection.execute(
        "SELECT id FROM entities WHERE wikidata_id = ?", (qid,)
    ).fetchone()[0]
    for alias in aliases:
        connection.execute(
            "INSERT INTO entity_aliases(entity_id, language, name, alias_type, snapshot_id) "
            "VALUES (?, 'en', ?, 'alias', 1)",
            (entity_id, alias),
        )
    page = connection.execute(
        "INSERT INTO source_pages(provider, language, external_page_id, title, extract, "
        "revision_id, wikidata_id) VALUES ('wikipedia', 'en', ?, ?, ?, ?, ?)",
        (page_id, title, extract, page_revision or revision, qid),
    ).lastrowid
    stored = connection.execute(
        "INSERT INTO source_revisions(source_page_id, external_revision_id) VALUES (?, ?)",
        (page, revision),
    ).lastrowid
    connection.execute(
        "INSERT INTO person_source_pages VALUES (?, 'en', ?, ?, ?)",
        (entity_id, page, stored, state),
    )
    connection.commit()


class RepositoryStageNameTests(unittest.TestCase):

    def setUp(self) -> None:
        self.directory = tempfile.TemporaryDirectory()
        self.repository = Repository(Path(self.directory.name) / "kpop.db")
        self.connection = self.repository.connection
        self.connection.execute(
            "INSERT INTO collection_runs(id, category, started_at, status) "
            "VALUES (1, 'test', '2026-11-29T00:00:00Z', 'completed')"
        )

    def tearDown(self) -> None:
        self.repository.connection.close()
        self.directory.cleanup()

    def _person(
        self, qid: str, canonical: str, aliases: tuple[tuple[str, str, str | None], ...],
        lead: str, title: str, page_id: int, revision: int, entity_type: str = "person",
    ) -> None:
        snapshot = self.connection.execute(
            "INSERT INTO wikidata_entity_snapshots(wikidata_id, external_revision_id, "
            "request_profile, snapshot_path, content_sha256, fetched_at) "
            "VALUES (?, ?, 'subject-v1', ?, ?, '2026-11-29T00:00:00Z')",
            (qid, revision + 1, f"wikidata/subject-v1/{qid}/1.json.gz", "0" * 64),
        ).lastrowid
        entity = self.connection.execute(
            "INSERT INTO entities(wikidata_id, entity_type, canonical_name, snapshot_id, "
            "created_at, updated_at) VALUES (?, ?, ?, ?, 'now', 'now')",
            (qid, entity_type, canonical, snapshot),
        ).lastrowid
        for name, alias_type, source_property in aliases:
            self.connection.execute(
                "INSERT INTO entity_aliases(entity_id, name, language, alias_type, "
                "source_property, snapshot_id) VALUES (?, ?, ?, ?, ?, ?)",
                (entity, name, "und" if alias_type == "pseudonym" else "en", alias_type,
                 source_property, snapshot),
            )
        page = self.connection.execute(
            "INSERT INTO source_pages(provider, language, external_page_id, title, "
            "canonical_url, extract, revision_id, fetched_at, last_run_id, wikidata_id) "
            "VALUES ('wikipedia', 'en', ?, ?, 'https://en.wikipedia.org', ?, ?, 'now', 1, ?)",
            (page_id, title, lead, revision, qid),
        ).lastrowid
        stored = self.connection.execute(
            "INSERT INTO source_revisions(source_page_id, external_revision_id, snapshot_path, "
            "content_sha256, fetched_at, revision_timestamp) "
            "VALUES (?, ?, ?, ?, 'now', '2026-11-01T10:00:00Z')",
            (page, revision, f"wikipedia/en/{page_id}/{revision}.json.gz", "1" * 64),
        ).lastrowid
        self.connection.execute(
            "INSERT INTO person_source_pages(person_entity_id, language, requested_title, "
            "source_page_id, source_revision_id, page_wikidata_id, wikidata_snapshot_id, "
            "collection_run_id, state, checked_at) VALUES (?, 'en', ?, ?, ?, ?, ?, 1, "
            "'accepted', 'now')",
            (entity, title, page, stored, qid, snapshot),
        )

    def test_evidence_points_to_the_page_revision_and_the_wikidata_name(self) -> None:
        self._person(
            "Q7137681", "Park Chan-yeol",
            (("Park Chan-yeol", "label", None), ("Loey", "alias", None),
             ("Loey", "pseudonym", "P742")),
            CHANYEOL_LEAD, "Chanyeol", 34434999, 1379375955,
        )
        self._person(
            "Q21824968", "Choi Seung-cheol",
            (("Choi Seung-cheol", "label", None), ("S.Coups", "alias", None)),
            "Choi Seung-cheol (Korean: 최승철; born 8 August 1995), known by his stage name "
            "S.Coups (에스쿱스), is a South Korean rapper.",
            "S.Coups", 47000001, 1380464950,
        )
        found = load_stage_names(self.connection)
        self.assertEqual(sorted(found), ["Q21824968", "Q7137681"])
        name, evidence = found["Q7137681"]
        self.assertEqual(name, "Chanyeol")
        self.assertEqual(
            [item.payload() for item in evidence],
            [{
                "fact_base_id": "stage_name:Q7137681",
                "locator": "wikipedia:en:pageid=34434999:revid=1379375955#extract[83:91]",
                "revision_id": 1379375955,
                "revision_timestamp": "2026-11-01T10:00:00Z",
                "source_key": "wikipedia:en",
                "source_url": "https://en.wikipedia.org/w/index.php?curid=34434999&oldid=1379375955",
            }],
        )
        name, evidence = found["Q21824968"]
        self.assertEqual(name, "S.Coups")
        self.assertEqual(evidence[1].source_key, "wikidata")
        self.assertEqual(evidence[1].locator, "wikidata:Q21824968:revid=1380464951#aliases.en")
        self.assertEqual(evidence[1].revision_id, 1380464951)

    def test_a_pseudonym_alone_changes_nothing(self) -> None:
        self._person(
            "Q61100669", "Changbin",
            (("Changbin", "label", None), ("SpearB", "pseudonym", "P742")),
            "Seo Chang-bin (Korean: 서창빈; born August 11, 1999), known mononymously as "
            "Changbin, is a South Korean rapper.",
            "Changbin", 56000001, 1381712960,
        )
        self.assertEqual(load_stage_names(self.connection), {})

    def test_a_name_two_people_would_share_is_dropped_for_both(self) -> None:
        for qid, canonical, page_id in (
            ("Q65054015", "Jung Woo-young", 1), ("Q488344", "Jang Wooyoung", 2),
        ):
            self._person(
                qid, canonical, ((canonical, "label", None), ("Wooyoung", "alias", None)),
                f"{canonical} (born 1990), known mononymously as Wooyoung, is a singer.",
                "Wooyoung", page_id, 100 + page_id,
            )
        self.assertEqual(load_stage_names(self.connection), {})

    def test_a_name_a_group_already_uses_is_dropped(self) -> None:
        self._person(
            "Q24276424", "Kim Seok-jin", (("Jin", "alias", None),), JIN_LEAD, "Jin (singer)",
            3, 103,
        )
        self.connection.execute(
            "INSERT INTO entities(wikidata_id, entity_type, canonical_name, snapshot_id, "
            "created_at, updated_at) VALUES ('Q999', 'group', 'JIN', 1, 'now', 'now')"
        )
        self.assertEqual(load_stage_names(self.connection), {})

    def test_an_extract_of_another_revision_proves_nothing(self) -> None:
        self._person(
            "Q24276424", "Kim Seok-jin", (("Jin", "alias", None),), JIN_LEAD, "Jin (singer)",
            3, 103,
        )
        self.connection.execute("UPDATE source_pages SET revision_id = 104")
        self.assertEqual(load_stage_names(self.connection), {})

    def test_a_refused_page_proves_nothing(self) -> None:
        self._person(
            "Q24276424", "Kim Seok-jin", (("Jin", "alias", None),), JIN_LEAD, "Jin (singer)",
            3, 103,
        )
        self.connection.execute(
            "UPDATE person_source_pages SET state = 'rejected', reason = 'redirect', "
            "source_page_id = NULL, source_revision_id = NULL"
        )
        self.assertEqual(load_stage_names(self.connection), {})

    def test_groups_are_never_renamed(self) -> None:
        self._person(
            "Q13580495", "BTS", (("BTS", "label", None), ("Bangtan Boys", "alias", None)),
            "BTS (Korean: 방탄소년단), known professionally as Bangtan Boys, is a boy band.",
            "BTS", 4, 104, entity_type="group",
        )
        self.assertEqual(load_stage_names(self.connection), {})

    def test_with_stage_names_keeps_the_canonical_name_and_the_aliases(self) -> None:
        self._person(
            "Q7137681", "Park Chan-yeol", (("Park Chan-yeol", "label", None),),
            CHANYEOL_LEAD, "Chanyeol", 34434999, 1379375955,
        )
        before = _load_entities(self.connection)
        after = with_stage_names(self.connection, before)
        person = next(item for item in after.values() if item.wikidata_id == "Q7137681")
        self.assertEqual(person.canonical_name, "Park Chan-yeol")
        self.assertEqual(person.name("pt-BR"), "Chanyeol")
        self.assertEqual(person.name("en"), "Chanyeol")
        self.assertIn("Park Chan-yeol", person.identity_names())
        self.assertIn("Chanyeol", person.identity_names())
        unchanged = next(item for item in before.values() if item.wikidata_id == "Q7137681")
        self.assertEqual(unchanged.name("en"), "Park Chan-yeol")


class ReserveTests(unittest.TestCase):
    def test_database_without_person_pages_proves_nothing(self) -> None:
        connection = build_word_search_test_database()
        self.assertEqual(load_stage_names(connection), {})
        entities = _load_entities(connection)
        self.assertEqual(with_stage_names(connection, entities), entities)


class DatasetVersionTests(unittest.TestCase):
    def test_version_is_the_same_without_a_stage_name_and_changes_with_one(self) -> None:
        connection = build_quiz_database()
        reference = date(2026, 11, 30)
        add_stage_name_page(
            connection, "QP1",
            "Person 1 (born 1991), known professionally as Lumen Kai, is a singer.",
            "Lumen Kai", aliases=("Lumen Kai",),
        )
        plain = _dataset_version(connection, _load_entities(connection), reference)
        staged = with_stage_names(connection, _load_entities(connection))
        self.assertNotEqual(_dataset_version(connection, staged, reference), plain)
        connection.execute("DROP TABLE person_source_pages")
        self.assertEqual(with_stage_names(connection, _load_entities(connection)),
                         _load_entities(connection))
        self.assertEqual(
            _dataset_version(connection, with_stage_names(connection, _load_entities(connection)),
                             reference),
            plain,
        )

    def test_page_without_a_proof_leaves_the_quiz_byte_identical(self) -> None:
        connection = build_quiz_database()
        reference = date(2026, 11, 30)
        before, _ = generate_dataset(connection, reference_date=reference)
        add_stage_name_page(
            connection, "QP1", "Person 1 (born 1991), also known as Person 1, is a singer.",
            "Person 1",
        )
        after, _ = generate_dataset(connection, reference_date=reference)
        self.assertEqual(json.dumps(after, sort_keys=True), json.dumps(before, sort_keys=True))


class GameTests(unittest.TestCase):
    def test_quiz_shows_the_stage_name_with_its_evidence(self) -> None:
        connection = build_quiz_database()
        add_stage_name_page(
            connection, "QP1",
            "Person 1 (born 1991), known professionally as Lumen Kai, is a singer.",
            "Lumen Kai", aliases=("Lumen Kai",),
        )
        dataset, _ = generate_dataset(connection, reference_date=date(2026, 11, 30))
        validate_dataset(dataset)
        shown = [
            question for question in dataset["questions"]
            if "Lumen Kai" in question["prompt"]
            or any(option["label"] == "Lumen Kai" for option in question["options"])
        ]
        self.assertTrue(shown)
        for question in shown:
            self.assertIn("stage_name:QP1", question["fact_base_ids"])
            self.assertIn(
                "wikipedia:en:pageid=7001:revid=9001#extract[46:55]",
                [item["locator"] for item in question["evidence"]],
            )
        for question in dataset["questions"]:
            self.assertNotIn("Person 1", question["prompt"])
            self.assertNotIn("Person 1", [option["label"] for option in question["options"]])

    def test_word_search_places_the_stage_name_and_keeps_the_canonical_name(self) -> None:
        connection = word_search_with_bts()
        add_stage_name_page(connection, "Q24276424", JIN_LEAD, "Jin (singer)", aliases=("Jin",))
        puzzle = generate_word_search_puzzle(
            connection, seed="stage", reference_date=date(2026, 9, 18),
            theme_filter=f"members_{BTS_QID.lower()}",
        )
        word = next(item for item in puzzle["words"] if item["id"] == "Q24276424")
        self.assertEqual(word["word"], "JIN")
        self.assertEqual(word["labels"], {"pt-BR": "Jin", "en": "Jin"})
        self.assertEqual(word["canonical_name"], "Kim Seok-jin")
        self.assertIn("stage_name:Q24276424", [item["fact_base_id"] for item in word["evidence"]])

    def test_word_search_keeps_the_canonical_name_when_the_stage_name_is_too_short(self) -> None:
        connection = word_search_with_bts()
        add_stage_name_page(
            connection, "Q24276424",
            "Kim Seok-jin (born December 4, 1992), known professionally as J, is a singer.",
            "J (singer)", aliases=("J",),
        )
        puzzle = generate_word_search_puzzle(
            connection, seed="stage", reference_date=date(2026, 9, 18),
            theme_filter=f"members_{BTS_QID.lower()}",
        )
        word = next(item for item in puzzle["words"] if item["id"] == "Q24276424")
        self.assertEqual(word["word"], "KIMSEOKJIN")
        self.assertNotIn("stage_name:Q24276424", [item["fact_base_id"] for item in word["evidence"]])

    def test_name_guess_targets_the_stage_name(self) -> None:
        connection = single_person_database("Q20000001", "Kim Ji-soo")
        before = generate_name_guess_puzzle(
            connection, seed="stage", reference_date=date(2026, 11, 30)
        )
        self.assertEqual(before["target"]["normalized_name"], "KIMJISOO")
        add_stage_name_page(
            connection, "Q20000001",
            "Kim Ji-soo (Korean: 김지수; born January 3, 1995), known mononymously as Jisoo, "
            "is a South Korean singer.",
            "Jisoo", aliases=("Jisoo",),
        )
        puzzle = generate_name_guess_puzzle(
            connection, seed="stage", reference_date=date(2026, 11, 30)
        )
        validate_name_guess_puzzle(puzzle)
        target = puzzle["target"]
        self.assertEqual(target["normalized_name"], "JISOO")
        self.assertEqual(target["labels"], {"pt-BR": "Jisoo", "en": "Jisoo"})
        self.assertEqual(target["canonical_name"], "Kim Ji-soo")
        self.assertIn("stage_name:Q20000001",
                      [item["fact_base_id"] for item in target["evidence"]])

    def test_timeline_birth_uses_the_stage_name_with_its_evidence(self) -> None:
        stage_evidence = Evidence(
            "stage_name:Q7137681", "wikipedia:en",
            "wikipedia:en:pageid=1:revid=2#extract[83:91]",
            "https://en.wikipedia.org/w/index.php?curid=1&oldid=2", 2,
        )
        person = Entity("Q7137681", "person", "Park Chan-yeol", {"en": "Park Chan-yeol"},
                        display_name="Chanyeol", display_evidence=(stage_evidence,))
        birth = Fact(
            "born-chanyeol", person, "born_on", None, "1992-11-27", 11, None, None, None, None,
            (), (Evidence("born-chanyeol", "wikidata", "claims/P569", "https://www.wikidata.org/w/index.php?title=Special:EntityPage/Q7137681&oldid=3", 3),),
        )
        candidate = _build_birth_candidates([birth])[0]
        self.assertEqual(candidate.entity_name, "Chanyeol")
        self.assertEqual(candidate.title["pt-BR"], "Nascimento de Chanyeol")
        self.assertIn("stage_name:Q7137681", [item["fact_base_id"] for item in candidate.evidence])

    def test_strands_never_reads_stage_names(self) -> None:
        connection = build_strands_test_database()
        add_stage_name_page(
            connection, "Q990001001",
            "Han Seoyeon (born 2000), known professionally as Seoyeon, is a singer.",
            "Seoyeon", aliases=("Seoyeon",),
        )
        self.assertIn("Q990001001", load_stage_names(connection))
        arguments = dict(seed="stage", reference_date=date(2026, 10, 21),
                         theme_filter=ROSTER_THEME_ID, time_limit_seconds=300.0)
        with patch.object(stage_names, "load_stage_names", side_effect=AssertionError):
            with_page = generate_strands_puzzle(connection, **arguments)
        connection.execute("DROP TABLE person_source_pages")
        without_page = generate_strands_puzzle(connection, **arguments)
        self.assertEqual(json.dumps(with_page, sort_keys=True),
                         json.dumps(without_page, sort_keys=True))


if __name__ == "__main__":
    unittest.main()
