"""Characterization tests for kpop_scraping.pairs_coverage.measure."""

from __future__ import annotations

import gzip
import hashlib
import json
import sqlite3
import tempfile
import unittest
from pathlib import Path

from kpop_scraping.pairs_coverage import SEMANTICS, VERSION, measure
from kpop_scraping.quiz_utils import hash_payload


class PairsCoverageMeasureTest(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.raw = self.root / "raw"
        self.raw.mkdir()
        self.db_path = self.root / "facts.db"
        self.conn = sqlite3.connect(self.db_path)
        self.addCleanup(self.conn.close)
        self.conn.executescript("""
            CREATE TABLE entities(id INTEGER PRIMARY KEY, wikidata_id TEXT, entity_type TEXT, canonical_name TEXT);
            CREATE TABLE entity_aliases(entity_id INTEGER, language TEXT, name TEXT, alias_type TEXT);
            CREATE TABLE facts(id INTEGER PRIMARY KEY, statement_id TEXT, subject_entity_id INTEGER, predicate TEXT,
              value_entity_id INTEGER, value_time TEXT, value_precision INTEGER, valid_from TEXT,
              valid_from_precision INTEGER, valid_to TEXT, valid_to_precision INTEGER,
              quality_flags_json TEXT, status TEXT, status_reason TEXT);
            CREATE TABLE wikidata_entity_snapshots(id INTEGER PRIMARY KEY, wikidata_id TEXT, external_revision_id INTEGER);
            CREATE TABLE source_pages(id INTEGER PRIMARY KEY, wikidata_id TEXT, language TEXT, external_page_id INTEGER, revision_id INTEGER);
            CREATE TABLE source_revisions(id INTEGER PRIMARY KEY, source_page_id INTEGER, external_revision_id INTEGER);
            CREATE TABLE source_revision_wikitext(source_revision_id INTEGER, snapshot_path TEXT, content_sha256 TEXT);
            CREATE TABLE fact_evidence(fact_id INTEGER, evidence_type TEXT, source_key TEXT, locator TEXT,
              wikidata_snapshot_id INTEGER, source_revision_id INTEGER);
        """)

    def _add_group_and_member(self, idx: int, *, compress: bool = False) -> None:
        group_qid = f"Q{idx}"
        person_qid = f"Q{100 + idx}"
        page_id = idx
        rev_id = 1000 + idx
        self.conn.execute("INSERT INTO entities VALUES (?, ?, 'group', ?)", (idx, group_qid, f"Group {idx}"))
        self.conn.execute("INSERT INTO entities VALUES (?, ?, 'person', ?)", (100 + idx, person_qid, f"Person {idx}"))
        self.conn.execute("INSERT INTO source_pages VALUES (?, ?, 'en', ?, ?)", (idx, group_qid, page_id, rev_id))
        self.conn.execute("INSERT INTO source_revisions VALUES (?, ?, ?)", (idx, idx, rev_id))

        text = f"{{{{Infobox musical artist\n|current_members = [[Person {idx}]]\n}}}}"
        payload = json.dumps({"pageid": page_id, "revid": rev_id, "wikitext": text}).encode()
        if compress:
            rel_path = f"{idx}.json.gz"
            content = gzip.compress(payload)
        else:
            rel_path = f"{idx}.json"
            content = payload
        (self.raw / rel_path).write_bytes(content)
        sha = hashlib.sha256(payload).hexdigest()
        self.conn.execute("INSERT INTO source_revision_wikitext VALUES (?, ?, ?)", (idx, rel_path, sha))

        self.conn.execute(
            "INSERT INTO facts VALUES (?, ?, ?, 'has_member', ?, NULL,NULL,NULL,NULL,NULL,NULL,'[]','accepted',NULL)",
            (idx, f"stmt-{idx}", idx, 100 + idx),
        )
        locator = f"wikipedia:en:pageid={page_id}:revid={rev_id}#wikitext[43:55]"
        self.conn.execute(
            "INSERT INTO fact_evidence VALUES (?, 'wikipedia_revision', 'wikipedia:en', ?, NULL, ?)",
            (idx, locator, idx),
        )

    def test_invalid_size_raises_value_error(self) -> None:
        for bad_size in (0, 3, 7):
            with self.subTest(size=bad_size), self.assertRaises(ValueError):
                measure(self.conn, self.raw, size=bad_size)

    def test_deterministic_ready_report_and_sizes(self) -> None:
        for idx in range(1, 7):
            self._add_group_and_member(idx, compress=(idx % 2 == 0))
        self.conn.commit()

        for size in (4, 5, 6):
            with self.subTest(size=size):
                first = measure(self.conn, self.raw, size=size)
                second = measure(self.conn, self.raw, size=size)
                self.assertEqual(first, second)
                self.assertEqual(first["schema_version"], VERSION)
                self.assertEqual(first["semantics"], SEMANTICS)
                self.assertEqual(first["status"], "ready")
                self.assertEqual(first["requested_pairs"], size)
                self.assertEqual(first["accepted_relation_pairs"], 6)
                self.assertEqual(first["closed_rosters"], 6)
                self.assertEqual(first["searched_group_sets"], 1)
                self.assertTrue(first["search_complete"])
                self.assertEqual(len(first["sample"]["pairs"]), size)
                self.assertEqual(len(first["sample"]["matrix"]), size * size)
                without_id = {k: v for k, v in first.items() if k != "report_id"}
                self.assertEqual(first["report_id"], hash_payload(without_id))

    def test_snapshot_rejection_reasons_and_skipped_non_groups(self) -> None:
        for idx in range(1, 5):
            self._add_group_and_member(idx)

        # Person page should be silently skipped (not counted in rejected_rosters).
        self.conn.execute("INSERT INTO source_pages VALUES (99, 'Q101', 'en', 99, 1099)")
        self.conn.execute("INSERT INTO source_revisions VALUES (99, 99, 1099)")
        self.conn.execute("INSERT INTO source_revision_wikitext VALUES (99, 'missing.json', 'deadbeef')")

        # Outside raw_root
        outside = self.root / "outside.json"
        outside.write_text("{}")
        self.conn.execute("UPDATE source_revision_wikitext SET snapshot_path='../outside.json' WHERE source_revision_id=1")

        # Missing file
        self.conn.execute("UPDATE source_revision_wikitext SET snapshot_path='missing.json' WHERE source_revision_id=2")

        # Identity mismatch (wrong pageid)
        bad_id = json.dumps({"pageid": 999, "revid": 1003, "wikitext": ""}).encode()
        (self.raw / "3.json").write_bytes(bad_id)
        self.conn.execute(
            "UPDATE source_revision_wikitext SET content_sha256=? WHERE source_revision_id=3",
            (hashlib.sha256(bad_id).hexdigest(),),
        )

        # Duplicate roster identity via alias
        self.conn.execute("INSERT INTO entity_aliases VALUES (104, 'en', 'Alias Four', 'alias')")
        dup_text = "{{Infobox musical artist\n|current_members = [[Person 4]] [[Alias Four]]\n}}"
        dup_payload = json.dumps({"pageid": 4, "revid": 1004, "wikitext": dup_text}).encode()
        (self.raw / "4.json").write_bytes(dup_payload)
        self.conn.execute(
            "UPDATE source_revision_wikitext SET content_sha256=? WHERE source_revision_id=4",
            (hashlib.sha256(dup_payload).hexdigest(),),
        )
        self.conn.execute(
            "UPDATE fact_evidence SET locator=? WHERE fact_id=4",
            (f"wikipedia:en:pageid=4:revid=1004#wikitext[43:{len(dup_text) - 3}]",),
        )
        self.conn.commit()

        report = measure(self.conn, self.raw, size=4)
        self.assertEqual(report["status"], "insufficient_coverage")
        self.assertEqual(report["closed_rosters"], 0)
        self.assertEqual(report["searched_group_sets"], 0)
        self.assertTrue(report["search_complete"])
        self.assertIsNone(report["sample"])
        self.assertEqual(
            report["rejected_rosters"],
            {
                "FileNotFoundError": 1,
                "duplicate_roster_identity": 1,
                "snapshot_identity_mismatch": 1,
                "snapshot_outside_raw_root": 1,
            },
        )

    def test_invalid_qid_and_first_valid_revision_wins(self) -> None:
        for idx in range(1, 5):
            self._add_group_and_member(idx)
        # Invalid QID on group 1
        self.conn.execute("UPDATE entities SET wikidata_id='Q01' WHERE id=1")
        self.conn.execute("UPDATE source_pages SET wikidata_id='Q01' WHERE id=1")

        # Second language revision for group 2 that fails does not erase first valid one.
        self.conn.execute("INSERT INTO source_pages VALUES (20, 'Q2', 'ko', 20, 2020)")
        self.conn.execute("INSERT INTO source_revisions VALUES (20, 20, 2020)")
        self.conn.execute("INSERT INTO source_revision_wikitext VALUES (20, 'missing_ko.json', 'abc')")
        self.conn.commit()

        report = measure(self.conn, self.raw, size=4)
        self.assertEqual(report["closed_rosters"], 3)
        self.assertEqual(
            report["rejected_rosters"],
            {"FileNotFoundError": 1, "invalid_qid": 1},
        )
