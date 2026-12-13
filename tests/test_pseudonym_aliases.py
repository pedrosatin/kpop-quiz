import gzip
import sqlite3
import tempfile
import unittest
from datetime import date
from pathlib import Path

from kpop_scraping.crossword_daily_repository import read_base
from kpop_scraping.entities import extract_aliases, extract_pseudonyms, matching_names
from kpop_scraping.fact_pipeline import extract_facts
from kpop_scraping.fact_store import FactStore
from kpop_scraping.quiz_repository import _dataset_version, _load_entities
from kpop_scraping.rebuild_cache import export_reserve
from kpop_scraping.release_pipeline import _catalog_group_names
from kpop_scraping.storage import MIGRATIONS, Repository, apply_migrations
from kpop_scraping.wikidata import SUBJECT_PROFILE, EntityDocument
from tests.wikidata_fixture import SUNMI, FixtureWikidataClient, build_catalog, load_fixture


def pseudonym(value, rank="normal", ended=None, statement_id=None):
    statement = {
        "id": statement_id or f"Q1${value}",
        "rank": rank,
        "mainsnak": {
            "snaktype": "value",
            "property": "P742",
            "datatype": "string",
            "datavalue": {"type": "string", "value": value},
        },
        "type": "statement",
    }
    if ended is not None:
        statement["qualifiers"] = {"P582": [{"snaktype": ended, "property": "P582"}]}
    return statement


def person(qid="Q1", label="Park Chan-yeol", pseudonyms=()):
    entity = {
        "id": qid,
        "labels": {"en": {"language": "en", "value": label}},
        "aliases": {"en": [{"language": "en", "value": "Chanyeol"}]},
        "claims": {},
    }
    if pseudonyms:
        entity["claims"]["P742"] = list(pseudonyms)
    return entity


class ExtractPseudonymsTest(unittest.TestCase):
    def test_preferred_rank_comes_first_and_ended_or_deprecated_are_dropped(self):
        entity = person(pseudonyms=[
            pseudonym("Osaka prince"),
            pseudonym("Old name", ended="value"),
            pseudonym("Unknown end", ended="somevalue"),
            pseudonym("Still current", ended="novalue"),
            pseudonym("Wrong", rank="deprecated"),
            pseudonym("Red Angel", rank="preferred"),
            pseudonym("Osaka prince", statement_id="Q1$dup"),
            pseudonym("  "),
            {"rank": "normal", "mainsnak": {"snaktype": "somevalue", "property": "P742"}},
            "not a statement",
        ])
        self.assertEqual(
            [(a.name, a.language, a.alias_type, a.source_property) for a in extract_pseudonyms(entity)],
            [
                ("Red Angel", "und", "pseudonym", "P742"),
                ("Osaka prince", "und", "pseudonym", "P742"),
                ("Still current", "und", "pseudonym", "P742"),
            ],
        )

    def test_order_within_a_rank_follows_the_revision(self):
        entity = person(pseudonyms=[pseudonym("Agust D"), pseudonym("Suga"), pseudonym("슈가")])
        self.assertEqual([a.name for a in extract_pseudonyms(entity)], ["Agust D", "Suga", "슈가"])
        self.assertEqual(extract_pseudonyms(person()), [])

    def test_evidence_names_ignore_the_pseudonym(self):
        entity = person(pseudonyms=[pseudonym("Loey")])
        self.assertNotIn("pseudonym", {a.alias_type for a in extract_aliases(entity)})
        self.assertEqual(matching_names(extract_aliases(entity)), ("Park Chan-yeol", "Chanyeol"))


class StoredPseudonymTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)

    def tearDown(self):
        self.directory.cleanup()

    def save(self, repository, entity, entity_type="person", revision=100):
        store = FactStore(repository)
        run_id = store.start_run("test", None)
        document = EntityDocument(entity["id"], entity["id"], revision, entity)
        snapshot_id = store.save_entity_snapshot(run_id, document, SUBJECT_PROFILE.name)
        entity_id, _ = store.save_entity(document, snapshot_id, SUBJECT_PROFILE.name, entity_type)
        repository.connection.commit()
        return entity_id, snapshot_id

    def aliases(self, repository, entity_id):
        return [
            tuple(row)
            for row in repository.connection.execute(
                """SELECT name, language, alias_type, source_property, snapshot_id
                FROM entity_aliases WHERE entity_id=? ORDER BY id""",
                (entity_id,),
            )
        ]

    def test_save_entity_stores_the_pseudonym_with_the_revision_snapshot(self):
        entity = person(pseudonyms=[pseudonym("Loey"), pseudonym("Gone", ended="value")])
        with Repository(self.root / "kpop.db", raw_dir=self.root / "raw") as repository:
            entity_id, snapshot_id = self.save(repository, entity)
            stored = self.aliases(repository, entity_id)
            revision = repository.connection.execute(
                "SELECT wikidata_id, external_revision_id FROM wikidata_entity_snapshots WHERE id=?",
                (snapshot_id,),
            ).fetchone()
        self.assertIn(("Loey", "und", "pseudonym", "P742", snapshot_id), stored)
        self.assertNotIn("Gone", [row[0] for row in stored])
        self.assertEqual(tuple(revision), ("Q1", 100))

    def test_check_accepts_the_new_type_only_with_its_property(self):
        with Repository(self.root / "kpop.db", raw_dir=self.root / "raw") as repository:
            entity_id, snapshot_id = self.save(repository, person())
            insert = (
                "INSERT INTO entity_aliases(entity_id, name, language, alias_type, "
                "source_property, snapshot_id) VALUES (?, ?, 'und', ?, ?, ?)"
            )
            repository.connection.execute(insert, (entity_id, "Loey", "pseudonym", "P742", snapshot_id))
            for alias_type, source_property in (("pseudonym", None), ("pseudonym", "P1449"), ("nickname", None)):
                with (
                    self.subTest(alias_type=alias_type, source_property=source_property),
                    self.assertRaises(sqlite3.IntegrityError),
                ):
                    repository.connection.execute(
                        insert, (entity_id, "X", alias_type, source_property, snapshot_id)
                    )

    def test_database_at_migration_13_keeps_its_aliases_and_accepts_pseudonyms(self):
        database = self.root / "v13.db"
        connection = sqlite3.connect(database)
        apply_migrations(connection, MIGRATIONS[:13])
        connection.executescript(
            """
            INSERT INTO wikidata_entity_snapshots(id, wikidata_id, external_revision_id,
                request_profile, snapshot_path, content_sha256, fetched_at)
            VALUES (7, 'Q9', 5, 'subject-v1', 'wikidata/subject-v1/Q9/5.json.gz',
                    printf('%064d', 0), 't');
            INSERT INTO entities(id, wikidata_id, entity_type, canonical_name, snapshot_id,
                created_at, updated_at) VALUES (3, 'Q9', 'person', 'Kim', 7, 't', 't');
            INSERT INTO entity_aliases VALUES (40, 3, 'Kim', 'en', 'label', NULL, 7);
            INSERT INTO entity_aliases VALUES (41, 3, '김', 'ko', 'native_name', 'P1559', 7);
            """
        )
        connection.commit()
        connection.close()
        with Repository(database, raw_dir=self.root / "raw") as repository:
            kept = self.aliases(repository, 3)
            versions = [row[0] for row in repository.connection.execute(
                "SELECT version FROM schema_migrations ORDER BY version"
            )]
            violations = repository.connection.execute("PRAGMA foreign_key_check").fetchall()
            ids = [row[0] for row in repository.connection.execute("SELECT id FROM entity_aliases")]
            entity_id, snapshot_id = self.save(repository, person(pseudonyms=[pseudonym("Loey")]))
            saved = self.aliases(repository, entity_id)
        self.assertEqual(kept, [("Kim", "en", "label", None, 7), ("김", "ko", "native_name", "P1559", 7)])
        self.assertEqual(ids, [40, 41])
        self.assertEqual(versions[-1], 14)
        self.assertEqual(violations, [])
        self.assertIn(("Loey", "und", "pseudonym", "P742", snapshot_id), saved)

    def test_fact_extraction_with_p742_completes_and_keeps_the_same_facts(self):
        fixture = load_fixture()
        outcomes = {}
        for variant in ("without", "with"):
            client = FixtureWikidataClient(fixture)
            if variant == "with":
                client.subjects[SUNMI].setdefault("claims", {})["P742"] = [
                    pseudonym("Miyayeah", statement_id=f"{SUNMI}$p742"),
                ]
            database = self.root / f"{variant}.db"
            with Repository(database, raw_dir=self.root / f"raw-{variant}") as repository:
                build_catalog(repository, fixture)
                extract_facts(repository, client)
                connection = repository.connection
                outcomes[variant] = {
                    "runs": [tuple(r) for r in connection.execute("SELECT status, error FROM fact_runs")],
                    "facts": [tuple(r) for r in connection.execute(
                        "SELECT statement_id, status, status_reason FROM facts ORDER BY statement_id"
                    )],
                    "evidence": connection.execute("SELECT COUNT(*) FROM fact_evidence").fetchone()[0],
                    "pseudonyms": [tuple(r) for r in connection.execute(
                        """SELECT e.wikidata_id, a.name, a.source_property, s.external_revision_id
                        FROM entity_aliases a JOIN entities e ON e.id=a.entity_id
                        JOIN wikidata_entity_snapshots s ON s.id=a.snapshot_id
                        WHERE a.alias_type='pseudonym'"""
                    )],
                    "other_aliases": connection.execute(
                        "SELECT COUNT(*) FROM entity_aliases WHERE alias_type != 'pseudonym'"
                    ).fetchone()[0],
                }
        revision = client.subjects[SUNMI]["lastrevid"]
        self.assertEqual(outcomes["with"]["runs"], [("completed", None)])
        self.assertEqual(outcomes["with"]["pseudonyms"], [(SUNMI, "Miyayeah", "P742", revision)])
        self.assertEqual(outcomes["without"]["pseudonyms"], [])
        for key in ("runs", "facts", "evidence", "other_aliases"):
            self.assertEqual(outcomes["with"][key], outcomes["without"][key], key)


class PseudonymReadersTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name)
        self.database = self.root / "kpop.db"
        self.repository = Repository(self.database, raw_dir=self.root / "raw")
        store = FactStore(self.repository)
        run_id = store.start_run("test", None)
        self.ids = {}
        for entity, entity_type in (
            (person("Q10", "BIGBANG"), "group"),
            (person("Q11", "Kwon Ji-yong"), "person"),
        ):
            document = EntityDocument(entity["id"], entity["id"], 1, entity)
            snapshot_id = store.save_entity_snapshot(run_id, document, SUBJECT_PROFILE.name)
            self.ids[entity["id"]], _ = store.save_entity(
                document, snapshot_id, SUBJECT_PROFILE.name, entity_type
            )
        self.repository.connection.commit()
        self.before = _dataset_version(
            self.repository.connection, _load_entities(self.repository.connection), date(2026, 12, 1)
        )
        for qid, name in (("Q10", "Big Bang Pseudonym"), ("Q11", "G-Dragon")):
            self.repository.connection.execute(
                """INSERT INTO entity_aliases(entity_id, name, language, alias_type,
                    source_property, snapshot_id)
                SELECT id, ?, 'und', 'pseudonym', 'P742', snapshot_id FROM entities WHERE wikidata_id=?""",
                (name, qid),
            )
        self.repository.connection.commit()

    def tearDown(self):
        self.repository.connection.close()
        self.directory.cleanup()

    def assert_no_pseudonym(self, names):
        self.assertTrue(names)
        self.assertFalse({"Big Bang Pseudonym", "G-Dragon"} & set(names), names)

    def test_quiz_entities_and_dataset_version_ignore_the_pseudonym(self):
        connection = self.repository.connection
        entities = _load_entities(connection)
        for entity in entities.values():
            self.assert_no_pseudonym(entity.aliases)
        self.assertEqual(_dataset_version(connection, entities, date(2026, 12, 1)), self.before)

    def test_crossword_and_release_readers_ignore_the_pseudonym(self):
        base = read_base(self.repository.connection)
        self.assert_no_pseudonym(base.groups["Q10"]["aliases"])
        self.assert_no_pseudonym(_catalog_group_names(self.repository.connection, self.ids["Q10"]))

    def test_publication_reserve_keeps_the_type_so_readers_filter_it(self):
        reserve = self.root / "reserve.sqlite.gz"
        export_reserve(self.database, reserve)
        restored = self.root / "reserve.sqlite"
        restored.write_bytes(gzip.decompress(reserve.read_bytes()))
        connection = sqlite3.connect(restored)
        connection.row_factory = sqlite3.Row
        try:
            types = {row[0] for row in connection.execute("SELECT alias_type FROM entity_aliases")}
            entities = _load_entities(connection)
            base = read_base(connection)
        finally:
            connection.close()
        self.assertIn("pseudonym", types)
        for entity in entities.values():
            self.assert_no_pseudonym(entity.aliases)
        self.assert_no_pseudonym(base.groups["Q10"]["aliases"])


if __name__ == "__main__":
    unittest.main()
