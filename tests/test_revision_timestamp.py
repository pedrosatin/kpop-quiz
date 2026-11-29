from __future__ import annotations

import gzip
import hashlib
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from kpop_scraping.mediawiki import MediaWikiClient
from kpop_scraping.puzzle_schema import serialize_evidence, validate_evidence
from kpop_scraping.quiz_models import Evidence
from kpop_scraping.revision_time import (
    MISSING_REVISION_TIMESTAMP,
    revision_timestamp_from_payload,
)
from kpop_scraping.storage import Repository, canonical_json


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(message)


class RevisionTimestampFromPayloadTest(unittest.TestCase):
    def test_reads_wikidata_modified(self) -> None:
        self.assertEqual(
            revision_timestamp_from_payload({"modified": "2026-09-26T13:53:56Z", "id": "Q1"}),
            "2026-09-26T13:53:56Z",
        )

    def test_reads_wikipedia_revision_timestamp(self) -> None:
        self.assertEqual(
            revision_timestamp_from_payload(
                {"revisions": [{"revid": 42, "timestamp": "2025-11-15T12:34:56Z"}]}
            ),
            "2025-11-15T12:34:56Z",
        )

    def test_returns_none_when_wikipedia_lacks_timestamp(self) -> None:
        self.assertIsNone(
            revision_timestamp_from_payload({"revisions": [{"revid": 42}]})
        )


class SerializeAndValidateRevisionTimestampTest(unittest.TestCase):
    def test_serialize_includes_timestamp_when_present(self) -> None:
        with_ts = Evidence(
            "fact-1",
            "wikidata",
            "claims/P31",
            "https://www.wikidata.org/w/index.php?oldid=9",
            9,
            "2026-09-26T13:53:56Z",
        )
        without = Evidence(
            "fact-2",
            "enwiki:1",
            "extract[0:1]",
            "https://en.wikipedia.org/w/index.php?oldid=1",
            1,
        )
        serialized = serialize_evidence([with_ts, without])
        self.assertEqual(
            serialized,
            [
                {
                    "fact_base_id": "fact-1",
                    "locator": "claims/P31",
                    "revision_id": 9,
                    "revision_timestamp": "2026-09-26T13:53:56Z",
                    "source_key": "wikidata",
                    "source_url": "https://www.wikidata.org/w/index.php?oldid=9",
                },
                {
                    "fact_base_id": "fact-2",
                    "locator": "extract[0:1]",
                    "revision_id": 1,
                    "source_key": "enwiki:1",
                    "source_url": "https://en.wikipedia.org/w/index.php?oldid=1",
                },
            ],
        )

    def test_validator_accepts_legacy_and_new_field(self) -> None:
        legacy = {
            "fact_base_id": "fact-1",
            "locator": "lead",
            "revision_id": 1,
            "source_key": "enwiki:1",
            "source_url": "https://en.wikipedia.org/w/index.php?oldid=1",
        }
        validate_evidence(_require, legacy, "cell[0]")
        validate_evidence(
            _require,
            {**legacy, "revision_timestamp": "2025-11-15T12:34:56Z"},
            "cell[0]",
        )
        with self.assertRaises(ValueError) as caught:
            validate_evidence(
                _require,
                {**legacy, "revision_timestamp": "2025-11-15"},
                "cell[0]",
            )
        self.assertIn("revision_timestamp", str(caught.exception))


class MediaWikiRequestsTimestampTest(unittest.TestCase):
    @patch.object(MediaWikiClient, "_get")
    def test_get_pages_asks_for_revision_timestamp(self, get) -> None:
        get.return_value = {
            "query": {
                "pages": [
                    {
                        "pageid": 1,
                        "title": "A",
                        "canonicalurl": "https://example.test/A",
                        "extract": " Intro. ",
                        "revisions": [
                            {"revid": 42, "timestamp": "2025-11-15T12:34:56Z"}
                        ],
                        "pageprops": {"wikibase_item": "Q1"},
                    }
                ]
            }
        }
        page = MediaWikiClient().get_pages([1])[0]
        self.assertEqual(page.revision_id, 42)
        self.assertEqual(
            revision_timestamp_from_payload(page.source_payload),
            "2025-11-15T12:34:56Z",
        )
        self.assertEqual(get.call_args.args[0]["rvprop"], "ids|timestamp")


class RepositoryBackfillAndPublishTest(unittest.TestCase):
    def test_backfill_reads_local_wikidata_snapshot_without_network(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with patch("kpop_scraping.http_request.open_url") as open_url:
                open_url.side_effect = AssertionError("no Wikimedia request")
                with Repository(root / "kpop.db", root / "raw") as repo:
                    payload = {
                        "id": "Q490213",
                        "lastrevid": 2549665183,
                        "modified": "2026-09-26T13:53:56Z",
                        "type": "item",
                    }
                    content = canonical_json(payload)
                    digest = hashlib.sha256(content).hexdigest()
                    relative = "wikidata/subject-v1/Q490213/2549665183.json.gz"
                    target = root / "raw" / relative
                    target.parent.mkdir(parents=True)
                    target.write_bytes(gzip.compress(content, mtime=0))
                    repo.connection.execute(
                        """
                        INSERT INTO wikidata_entity_snapshots(
                            wikidata_id, external_revision_id, request_profile,
                            snapshot_path, content_sha256, fetched_at, revision_timestamp
                        ) VALUES (?, ?, ?, ?, ?, ?, NULL)
                        """,
                        (
                            "Q490213",
                            2549665183,
                            "subject-v1",
                            relative,
                            digest,
                            "2026-09-27T20:05:20+00:00",
                        ),
                    )
                    repo.connection.commit()
                    updated = repo.backfill_revision_timestamps()
                    self.assertEqual(updated, 1)
                    row = repo.connection.execute(
                        "SELECT revision_timestamp FROM wikidata_entity_snapshots"
                    ).fetchone()
                    self.assertEqual(row["revision_timestamp"], "2026-09-26T13:53:56Z")
                self.assertEqual(open_url.call_count, 0)

    def test_wikipedia_without_timestamp_is_marked_missing(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with Repository(root / "kpop.db", root / "raw") as repo:
                run_id = repo.start_run("test")
                payload = {
                    "pageid": 1,
                    "title": "A",
                    "extract": "Intro.",
                    "revisions": [{"revid": 42}],
                }
                content = json.dumps(payload).encode()
                digest = hashlib.sha256(content).hexdigest()
                relative = "wikipedia/en/1/42.json.gz"
                target = root / "raw" / relative
                target.parent.mkdir(parents=True)
                target.write_bytes(gzip.compress(content, mtime=0))
                repo.connection.execute(
                    """
                    INSERT INTO source_pages(
                        provider, language, external_page_id, title, canonical_url,
                        extract, revision_id, fetched_at, last_run_id
                    ) VALUES ('wikipedia', 'en', 1, 'A', 'https://example.test/A',
                              'Intro.', 42, '2026-01-01T00:00:00+00:00', ?)
                    """,
                    (run_id,),
                )
                page_id = repo.connection.execute(
                    "SELECT id FROM source_pages"
                ).fetchone()["id"]
                repo.connection.execute(
                    """
                    INSERT INTO source_revisions(
                        source_page_id, external_revision_id, snapshot_path,
                        content_sha256, fetched_at, revision_timestamp
                    ) VALUES (?, 42, ?, ?, '2026-01-01T00:00:00+00:00', NULL)
                    """,
                    (page_id, relative, digest),
                )
                repo.connection.commit()
                repo.backfill_revision_timestamps()
                row = repo.connection.execute(
                    "SELECT revision_timestamp FROM source_revisions"
                ).fetchone()
                self.assertEqual(row["revision_timestamp"], MISSING_REVISION_TIMESTAMP)


if __name__ == "__main__":
    unittest.main()
