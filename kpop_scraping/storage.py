"""SQLite persistence and immutable source snapshots."""

from __future__ import annotations

import csv
import gzip
import hashlib
import json
import os
import re
import sqlite3
import sys
import tempfile
import zlib
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime, UTC
from pathlib import Path
from typing import Any

from . import rebuild_phases
from .mediawiki import EXTRACT_OVERSIZE, MAX_EXTRACT_BYTES, Page
from .revision_time import (
    MISSING_REVISION_TIMESTAMP,
    revision_timestamp_from_payload,
)

class SnapshotIntegrityError(RuntimeError):
    """Raised when immutable snapshot content does not match its identity."""

class SnapshotPathError(SnapshotIntegrityError):
    """A snapshot path resolves outside the raw directory.

    A reader sees it as a ``SnapshotIntegrityError``. A write never takes it
    for divergent content, so the file at that path is not quarantined.
    """

EXTRACT_DRIFT = "extract_drift"

@dataclass(frozen=True)
class ExtractDrift:
    """A stored revision whose extract came back different, with no new revision.

    TextExtracts renders the extract from the current parse of the revision,
    so an edit to a transcluded template or a parser deployment can change it
    while the ``revid`` stays the same. Every field comes from the code or
    from integers and hashes the pipeline computed, never from page text, so
    the CLI may put them in a workflow command.
    """

    provider: str
    language: str
    page_id: int
    revision_id: int
    stored_extract_sha256: str
    fetched_extract_sha256: str

    @property
    def detail(self) -> str:
        return (
            f"Extract of revision {self.revision_id} ({self.language}) differs from "
            f"the stored snapshot, which was kept; extract SHA-256 "
            f"{self.stored_extract_sha256} stored, {self.fetched_extract_sha256} fetched"
        )

def _text_sha256(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()

def _revision_content(payload: Any) -> tuple[int, int, str] | None:
    if not isinstance(payload, dict):
        return None
    revisions = payload.get("revisions")
    if (
        not isinstance(revisions, list)
        or not revisions
        or not isinstance(revisions[0], dict)
    ):
        return None
    page_id = payload.get("pageid")
    revision_id = revisions[0].get("revid")
    extract = payload.get("extract")
    if (
        not isinstance(page_id, int)
        or not isinstance(revision_id, int)
        or not isinstance(extract, str)
    ):
        return None
    return page_id, revision_id, extract.strip()

Migration = tuple[int, str, Sequence[str]]

MIGRATIONS: tuple[Migration, ...] = (
    (
        1,
        "initial_collection_tables",
        (
            """
            CREATE TABLE IF NOT EXISTS collection_runs (
                id INTEGER PRIMARY KEY,
                category TEXT NOT NULL,
                started_at TEXT NOT NULL,
                completed_at TEXT,
                status TEXT NOT NULL CHECK (status IN ('running', 'completed', 'failed')),
                pages_collected INTEGER NOT NULL DEFAULT 0,
                error TEXT
            )
            """,
            """
            CREATE TABLE IF NOT EXISTS source_pages (
                page_id INTEGER PRIMARY KEY,
                title TEXT NOT NULL,
                canonical_url TEXT NOT NULL,
                extract TEXT NOT NULL,
                revision_id INTEGER,
                fetched_at TEXT NOT NULL,
                last_run_id INTEGER NOT NULL REFERENCES collection_runs(id)
            )
            """,
            "CREATE INDEX IF NOT EXISTS source_pages_title_idx ON source_pages(title)",
        ),
    ),
    (
        2,
        "immutable_source_revisions",
        (
            "DROP INDEX IF EXISTS source_pages_title_idx",
            "ALTER TABLE source_pages RENAME TO source_pages_legacy",
            """
            CREATE TABLE source_pages (
                id INTEGER PRIMARY KEY,
                provider TEXT NOT NULL,
                language TEXT NOT NULL,
                external_page_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                canonical_url TEXT NOT NULL,
                extract TEXT NOT NULL,
                revision_id INTEGER,
                fetched_at TEXT NOT NULL,
                last_run_id INTEGER NOT NULL REFERENCES collection_runs(id),
                UNIQUE(provider, language, external_page_id)
            )
            """,
            """
            INSERT INTO source_pages(
                provider, language, external_page_id, title, canonical_url,
                extract, revision_id, fetched_at, last_run_id
            )
            SELECT 'wikipedia', 'en', page_id, title, canonical_url,
                   extract, revision_id, fetched_at, last_run_id
            FROM source_pages_legacy
            """,
            "DROP TABLE source_pages_legacy",
            "CREATE INDEX source_pages_title_idx ON source_pages(title)",
            """
            CREATE TABLE source_revisions (
                id INTEGER PRIMARY KEY,
                source_page_id INTEGER NOT NULL REFERENCES source_pages(id),
                external_revision_id INTEGER NOT NULL,
                snapshot_path TEXT NOT NULL,
                content_sha256 TEXT NOT NULL CHECK(length(content_sha256) = 64),
                fetched_at TEXT NOT NULL,
                UNIQUE(source_page_id, external_revision_id),
                UNIQUE(snapshot_path)
            )
            """,
            """
            CREATE TABLE collection_run_revisions (
                collection_run_id INTEGER NOT NULL REFERENCES collection_runs(id),
                source_revision_id INTEGER NOT NULL REFERENCES source_revisions(id),
                PRIMARY KEY(collection_run_id, source_revision_id)
            )
            """,
        ),
    ),
    (
        3,
        "validated_group_catalog",
        (
            "ALTER TABLE source_pages ADD COLUMN wikidata_id TEXT",
            """
            ALTER TABLE source_pages ADD COLUMN is_redirect INTEGER NOT NULL DEFAULT 0
            CHECK(is_redirect IN (0, 1))
            """,
            """
            ALTER TABLE source_pages ADD COLUMN is_disambiguation INTEGER NOT NULL DEFAULT 0
            CHECK(is_disambiguation IN (0, 1))
            """,
            """
            CREATE TABLE collection_issues (
                id INTEGER PRIMARY KEY,
                collection_run_id INTEGER NOT NULL REFERENCES collection_runs(id),
                external_page_id INTEGER NOT NULL,
                title TEXT NOT NULL,
                issue_code TEXT NOT NULL,
                detail TEXT,
                UNIQUE(collection_run_id, external_page_id, issue_code)
            )
            """,
            """
            CREATE TABLE wikidata_type_checks (
                id INTEGER PRIMARY KEY,
                wikidata_id TEXT NOT NULL,
                external_revision_id INTEGER NOT NULL,
                instance_of_json TEXT NOT NULL,
                fetched_at TEXT NOT NULL,
                UNIQUE(wikidata_id, external_revision_id)
            )
            """,
            """
            CREATE TABLE catalog_runs (
                id INTEGER PRIMARY KEY,
                classifier_version TEXT NOT NULL,
                started_at TEXT NOT NULL,
                completed_at TEXT,
                status TEXT NOT NULL CHECK(status IN ('running', 'completed', 'failed')),
                accepted INTEGER NOT NULL DEFAULT 0,
                rejected INTEGER NOT NULL DEFAULT 0,
                pending INTEGER NOT NULL DEFAULT 0,
                error TEXT
            )
            """,
            """
            CREATE TABLE catalog_entries (
                source_page_id INTEGER PRIMARY KEY REFERENCES source_pages(id),
                source_revision_id INTEGER NOT NULL REFERENCES source_revisions(id),
                analyzed_wikidata_id TEXT,
                state TEXT NOT NULL CHECK(state IN ('candidate', 'accepted', 'rejected')),
                rejection_reason TEXT,
                type_check_id INTEGER REFERENCES wikidata_type_checks(id),
                classifier_version TEXT NOT NULL,
                classified_at TEXT NOT NULL,
                CHECK(
                    (state = 'rejected' AND rejection_reason IS NOT NULL)
                    OR (state != 'rejected' AND rejection_reason IS NULL)
                )
            )
            """,
            "CREATE INDEX catalog_entries_state_idx ON catalog_entries(state)",
        ),
    ),
    (
        4,
        "wikidata_entities_and_facts",
        (
            """
            CREATE TABLE fact_runs (
                id INTEGER PRIMARY KEY,
                extractor_version TEXT NOT NULL,
                source_policy_version TEXT NOT NULL,
                started_at TEXT NOT NULL,
                completed_at TEXT,
                status TEXT NOT NULL CHECK(status IN ('running', 'completed', 'failed')),
                group_limit INTEGER CHECK(group_limit IS NULL OR group_limit > 0),
                groups_processed INTEGER NOT NULL DEFAULT 0,
                entities_saved INTEGER NOT NULL DEFAULT 0,
                wikidata_batches INTEGER NOT NULL DEFAULT 0,
                facts_accepted INTEGER NOT NULL DEFAULT 0,
                facts_rejected INTEGER NOT NULL DEFAULT 0,
                facts_conflict INTEGER NOT NULL DEFAULT 0,
                facts_superseded INTEGER NOT NULL DEFAULT 0,
                facts_stale INTEGER NOT NULL DEFAULT 0,
                statements_ignored INTEGER NOT NULL DEFAULT 0,
                error TEXT
            )
            """,
            """
            CREATE TABLE wikidata_entity_snapshots (
                id INTEGER PRIMARY KEY,
                wikidata_id TEXT NOT NULL,
                external_revision_id INTEGER NOT NULL CHECK(external_revision_id > 0),
                request_profile TEXT NOT NULL,
                snapshot_path TEXT NOT NULL,
                content_sha256 TEXT NOT NULL CHECK(length(content_sha256) = 64),
                fetched_at TEXT NOT NULL,
                UNIQUE(wikidata_id, external_revision_id, request_profile),
                UNIQUE(snapshot_path)
            )
            """,
            """
            CREATE TABLE fact_run_snapshots (
                fact_run_id INTEGER NOT NULL REFERENCES fact_runs(id),
                snapshot_id INTEGER NOT NULL REFERENCES wikidata_entity_snapshots(id),
                PRIMARY KEY(fact_run_id, snapshot_id)
            )
            """,
            """
            CREATE TABLE fact_issues (
                id INTEGER PRIMARY KEY,
                fact_run_id INTEGER NOT NULL REFERENCES fact_runs(id),
                wikidata_id TEXT NOT NULL,
                issue_code TEXT NOT NULL,
                detail TEXT NOT NULL,
                UNIQUE(fact_run_id, wikidata_id, issue_code, detail)
            )
            """,
            """
            CREATE TABLE entities (
                id INTEGER PRIMARY KEY,
                wikidata_id TEXT NOT NULL UNIQUE,
                entity_type TEXT NOT NULL CHECK(
                    entity_type IN (
                        'group', 'person', 'organization', 'place',
                        'genre', 'language', 'instrument'
                    )
                ),
                canonical_name TEXT NOT NULL,
                snapshot_id INTEGER NOT NULL REFERENCES wikidata_entity_snapshots(id),
                source_page_id INTEGER REFERENCES source_pages(id),
                last_fact_run_id INTEGER REFERENCES fact_runs(id),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE entity_aliases (
                id INTEGER PRIMARY KEY,
                entity_id INTEGER NOT NULL REFERENCES entities(id),
                name TEXT NOT NULL,
                language TEXT NOT NULL,
                alias_type TEXT NOT NULL CHECK(
                    alias_type IN ('label', 'alias', 'native_name', 'romanization')
                ),
                source_property TEXT,
                snapshot_id INTEGER NOT NULL REFERENCES wikidata_entity_snapshots(id),
                UNIQUE(entity_id, language, alias_type, name)
            )
            """,
            """
            CREATE TABLE facts (
                id INTEGER PRIMARY KEY,
                subject_entity_id INTEGER NOT NULL REFERENCES entities(id),
                predicate TEXT NOT NULL,
                property_id TEXT NOT NULL,
                statement_id TEXT NOT NULL UNIQUE,
                rank TEXT NOT NULL CHECK(rank IN ('preferred', 'normal')),
                value_wikidata_id TEXT,
                value_entity_id INTEGER REFERENCES entities(id),
                value_time TEXT,
                value_precision INTEGER,
                value_calendar TEXT,
                value_raw_json TEXT NOT NULL,
                valid_from TEXT,
                valid_from_precision INTEGER,
                valid_to TEXT,
                valid_to_precision INTEGER,
                qualifiers_json TEXT NOT NULL,
                references_json TEXT NOT NULL,
                status TEXT NOT NULL CHECK(
                    status IN ('accepted', 'rejected', 'conflict', 'superseded', 'stale')
                ),
                status_reason TEXT,
                quality_flags_json TEXT NOT NULL,
                snapshot_id INTEGER NOT NULL REFERENCES wikidata_entity_snapshots(id),
                fact_run_id INTEGER NOT NULL REFERENCES fact_runs(id),
                extractor_version TEXT NOT NULL,
                extracted_at TEXT NOT NULL,
                CHECK(value_wikidata_id IS NULL OR value_time IS NULL),
                CHECK(
                    status = 'rejected'
                    OR (value_wikidata_id IS NULL) != (value_time IS NULL)
                ),
                CHECK((value_time IS NULL) = (value_precision IS NULL)),
                CHECK(value_entity_id IS NULL OR value_wikidata_id IS NOT NULL),
                CHECK((valid_from IS NULL) = (valid_from_precision IS NULL)),
                CHECK((valid_to IS NULL) = (valid_to_precision IS NULL)),
                CHECK(
                    (status = 'accepted' AND status_reason IS NULL)
                    OR (status != 'accepted' AND status_reason IS NOT NULL)
                ),
                CHECK(
                    status != 'accepted'
                    OR value_wikidata_id IS NULL
                    OR value_entity_id IS NOT NULL
                )
            )
            """,
            "CREATE INDEX facts_subject_predicate_idx ON facts(subject_entity_id, predicate)",
            "CREATE INDEX facts_value_entity_idx ON facts(value_entity_id)",
            "CREATE INDEX facts_status_idx ON facts(status)",
            """
            CREATE TABLE fact_evidence (
                id INTEGER PRIMARY KEY,
                fact_id INTEGER NOT NULL REFERENCES facts(id),
                evidence_type TEXT NOT NULL CHECK(
                    evidence_type IN ('wikidata_reference', 'wikipedia_revision')
                ),
                wikidata_snapshot_id INTEGER REFERENCES wikidata_entity_snapshots(id),
                reference_hash TEXT,
                source_revision_id INTEGER REFERENCES source_revisions(id),
                source_key TEXT NOT NULL,
                locator TEXT NOT NULL,
                snippet TEXT,
                UNIQUE(fact_id, evidence_type, locator),
                CHECK(
                    (
                        evidence_type = 'wikidata_reference'
                        AND wikidata_snapshot_id IS NOT NULL
                        AND reference_hash IS NOT NULL
                        AND source_revision_id IS NULL
                    )
                    OR (
                        evidence_type = 'wikipedia_revision'
                        AND source_revision_id IS NOT NULL
                        AND wikidata_snapshot_id IS NULL
                        AND reference_hash IS NULL
                        AND snippet IS NOT NULL
                    )
                )
            )
            """,
        ),
    ),
    (
        5,
        "catalog_entity_links",
        (
            """
            CREATE TABLE catalog_entity_links (
                source_page_id INTEGER PRIMARY KEY REFERENCES catalog_entries(source_page_id),
                entity_id INTEGER NOT NULL REFERENCES entities(id),
                requested_wikidata_id TEXT NOT NULL,
                resolved_wikidata_id TEXT NOT NULL,
                fact_run_id INTEGER REFERENCES fact_runs(id),
                linked_at TEXT NOT NULL
            )
            """,
            "CREATE INDEX catalog_entity_links_entity_idx ON catalog_entity_links(entity_id)",
            """
            INSERT INTO catalog_entity_links(
                source_page_id, entity_id, requested_wikidata_id,
                resolved_wikidata_id, fact_run_id, linked_at
            )
            SELECT ce.source_page_id, e.id, ce.analyzed_wikidata_id,
                   e.wikidata_id, e.last_fact_run_id, e.updated_at
            FROM catalog_entries ce
            JOIN entities e ON e.id = (
                SELECT candidate.id
                FROM entities candidate
                WHERE candidate.entity_type = 'group'
                  AND candidate.source_page_id = ce.source_page_id
                ORDER BY candidate.last_fact_run_id DESC,
                         candidate.updated_at DESC,
                         candidate.id DESC
                LIMIT 1
            )
            WHERE ce.analyzed_wikidata_id IS NOT NULL
            """,
        ),
    ),
    (
        6,
        "release_catalog",
        (
            "ALTER TABLE entities RENAME TO entities_v5",
            "ALTER TABLE entity_aliases RENAME TO entity_aliases_v5",
            "ALTER TABLE facts RENAME TO facts_v5",
            "ALTER TABLE fact_evidence RENAME TO fact_evidence_v5",
            "ALTER TABLE catalog_entity_links RENAME TO catalog_entity_links_v5",
            "DROP INDEX IF EXISTS facts_subject_predicate_idx",
            "DROP INDEX IF EXISTS facts_value_entity_idx",
            "DROP INDEX IF EXISTS facts_status_idx",
            "DROP INDEX IF EXISTS catalog_entity_links_entity_idx",
            """
            CREATE TABLE entities (
                id INTEGER PRIMARY KEY,
                wikidata_id TEXT NOT NULL UNIQUE,
                entity_type TEXT NOT NULL CHECK(entity_type IN (
                    'group','person','organization','place','genre','language',
                    'instrument','release','album'
                )),
                canonical_name TEXT NOT NULL,
                snapshot_id INTEGER NOT NULL REFERENCES wikidata_entity_snapshots(id),
                source_page_id INTEGER REFERENCES source_pages(id),
                last_fact_run_id INTEGER REFERENCES fact_runs(id),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
            "INSERT INTO entities SELECT * FROM entities_v5",
            """
            CREATE TABLE entity_aliases (
                id INTEGER PRIMARY KEY,
                entity_id INTEGER NOT NULL REFERENCES entities(id),
                name TEXT NOT NULL, language TEXT NOT NULL,
                alias_type TEXT NOT NULL CHECK(alias_type IN ('label','alias','native_name','romanization')),
                source_property TEXT,
                snapshot_id INTEGER NOT NULL REFERENCES wikidata_entity_snapshots(id),
                UNIQUE(entity_id, language, alias_type, name)
            )
            """,
            "INSERT INTO entity_aliases SELECT * FROM entity_aliases_v5",
            """
            CREATE TABLE facts (
                id INTEGER PRIMARY KEY,
                subject_entity_id INTEGER NOT NULL REFERENCES entities(id),
                predicate TEXT NOT NULL, property_id TEXT NOT NULL,
                statement_id TEXT NOT NULL UNIQUE,
                rank TEXT NOT NULL CHECK(rank IN ('preferred','normal')),
                value_wikidata_id TEXT, value_entity_id INTEGER REFERENCES entities(id),
                value_time TEXT, value_precision INTEGER, value_calendar TEXT,
                value_raw_json TEXT NOT NULL, valid_from TEXT, valid_from_precision INTEGER,
                valid_to TEXT, valid_to_precision INTEGER,
                qualifiers_json TEXT NOT NULL, references_json TEXT NOT NULL,
                status TEXT NOT NULL CHECK(status IN ('accepted','rejected','conflict','superseded','stale')),
                status_reason TEXT, quality_flags_json TEXT NOT NULL,
                snapshot_id INTEGER NOT NULL REFERENCES wikidata_entity_snapshots(id),
                fact_run_id INTEGER NOT NULL REFERENCES fact_runs(id),
                extractor_version TEXT NOT NULL, extracted_at TEXT NOT NULL,
                CHECK(value_wikidata_id IS NULL OR value_time IS NULL),
                CHECK(status='rejected' OR (value_wikidata_id IS NULL)!=(value_time IS NULL)),
                CHECK((value_time IS NULL)=(value_precision IS NULL)),
                CHECK(value_entity_id IS NULL OR value_wikidata_id IS NOT NULL),
                CHECK((valid_from IS NULL)=(valid_from_precision IS NULL)),
                CHECK((valid_to IS NULL)=(valid_to_precision IS NULL)),
                CHECK((status='accepted' AND status_reason IS NULL) OR (status!='accepted' AND status_reason IS NOT NULL)),
                CHECK(status!='accepted' OR value_wikidata_id IS NULL OR value_entity_id IS NOT NULL)
            )
            """,
            "INSERT INTO facts SELECT * FROM facts_v5",
            "CREATE INDEX facts_subject_predicate_idx ON facts(subject_entity_id,predicate)",
            "CREATE INDEX facts_value_entity_idx ON facts(value_entity_id)",
            "CREATE INDEX facts_status_idx ON facts(status)",
            """
            CREATE TABLE fact_evidence (
                id INTEGER PRIMARY KEY,
                fact_id INTEGER NOT NULL REFERENCES facts(id),
                evidence_type TEXT NOT NULL CHECK(evidence_type IN ('wikidata_reference','wikipedia_revision')),
                wikidata_snapshot_id INTEGER REFERENCES wikidata_entity_snapshots(id),
                reference_hash TEXT, source_revision_id INTEGER REFERENCES source_revisions(id),
                source_key TEXT NOT NULL, locator TEXT NOT NULL, snippet TEXT,
                UNIQUE(fact_id,evidence_type,locator),
                CHECK((evidence_type='wikidata_reference' AND wikidata_snapshot_id IS NOT NULL AND reference_hash IS NOT NULL AND source_revision_id IS NULL)
                   OR (evidence_type='wikipedia_revision' AND source_revision_id IS NOT NULL AND wikidata_snapshot_id IS NULL AND reference_hash IS NULL AND snippet IS NOT NULL))
            )
            """,
            "INSERT INTO fact_evidence SELECT * FROM fact_evidence_v5",
            """
            CREATE TABLE catalog_entity_links (
                source_page_id INTEGER PRIMARY KEY REFERENCES catalog_entries(source_page_id),
                entity_id INTEGER NOT NULL REFERENCES entities(id),
                requested_wikidata_id TEXT NOT NULL, resolved_wikidata_id TEXT NOT NULL,
                fact_run_id INTEGER REFERENCES fact_runs(id), linked_at TEXT NOT NULL
            )
            """,
            "INSERT INTO catalog_entity_links SELECT * FROM catalog_entity_links_v5",
            "CREATE INDEX catalog_entity_links_entity_idx ON catalog_entity_links(entity_id)",
            "DROP TABLE fact_evidence_v5", "DROP TABLE facts_v5",
            "DROP TABLE entity_aliases_v5", "DROP TABLE catalog_entity_links_v5",
            "DROP TABLE entities_v5",
            """
            CREATE TABLE release_discovery_runs (
                id INTEGER PRIMARY KEY, discoverer_version TEXT NOT NULL,
                query TEXT NOT NULL, query_sha256 TEXT NOT NULL CHECK(length(query_sha256)=64),
                endpoint TEXT NOT NULL, started_at TEXT NOT NULL, completed_at TEXT,
                status TEXT NOT NULL CHECK(status IN ('running','completed','failed')),
                candidates_found INTEGER NOT NULL DEFAULT 0, candidates_accepted INTEGER NOT NULL DEFAULT 0,
                candidates_rejected INTEGER NOT NULL DEFAULT 0, error TEXT
            )
            """,
            """
            CREATE TABLE release_discovery_snapshots (
                id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES release_discovery_runs(id),
                snapshot_path TEXT NOT NULL UNIQUE, content_sha256 TEXT NOT NULL CHECK(length(content_sha256)=64),
                http_status INTEGER NOT NULL CHECK(http_status BETWEEN 100 AND 599),
                fetched_at TEXT NOT NULL
            )
            """,
            """
            CREATE TABLE release_discovery_groups (
                run_id INTEGER NOT NULL REFERENCES release_discovery_runs(id),
                group_entity_id INTEGER NOT NULL REFERENCES entities(id),
                PRIMARY KEY(run_id, group_entity_id)
            )
            """,
            """
            CREATE TABLE release_candidates (
                id INTEGER PRIMARY KEY, run_id INTEGER NOT NULL REFERENCES release_discovery_runs(id),
                group_entity_id INTEGER NOT NULL REFERENCES entities(id), requested_wikidata_id TEXT NOT NULL,
                resolved_wikidata_id TEXT, entity_id INTEGER REFERENCES entities(id),
                state TEXT NOT NULL CHECK(state IN ('candidate','accepted','rejected','stale')),
                reason TEXT, snapshot_id INTEGER REFERENCES wikidata_entity_snapshots(id),
                UNIQUE(run_id,group_entity_id,requested_wikidata_id)
            )
            """,
            "CREATE INDEX release_candidates_state_idx ON release_candidates(state)",
        ),
    ),
    (
        7,
        "release_wikipedia_evidence",
        (
            """
            CREATE TABLE release_source_pages (
                release_entity_id INTEGER NOT NULL REFERENCES entities(id),
                language TEXT NOT NULL CHECK(language IN ('en','pt','ko')),
                source_page_id INTEGER REFERENCES source_pages(id),
                source_revision_id INTEGER REFERENCES source_revisions(id),
                wikidata_snapshot_id INTEGER NOT NULL REFERENCES wikidata_entity_snapshots(id),
                state TEXT NOT NULL CHECK(state IN ('accepted','rejected','missing','stale')),
                reason TEXT,
                checked_at TEXT NOT NULL,
                PRIMARY KEY(release_entity_id, language),
                CHECK(
                    (state='accepted' AND source_page_id IS NOT NULL
                     AND source_revision_id IS NOT NULL AND reason IS NULL)
                    OR (state!='accepted' AND reason IS NOT NULL)
                )
            )
            """,
            "CREATE INDEX release_source_pages_revision_idx ON release_source_pages(source_revision_id)",
        ),
    ),
    (
        8,
        "group_pageview_relevance",
        (
            """
            CREATE TABLE group_pageview_runs (
                id INTEGER PRIMARY KEY,
                language TEXT NOT NULL CHECK(language='en'),
                access TEXT NOT NULL CHECK(access='all-access'),
                agent TEXT NOT NULL CHECK(agent='user'),
                start_date TEXT NOT NULL,
                end_date TEXT NOT NULL,
                started_at TEXT NOT NULL,
                completed_at TEXT,
                status TEXT NOT NULL CHECK(status IN ('running','completed','failed')),
                groups_requested INTEGER NOT NULL DEFAULT 0,
                groups_collected INTEGER NOT NULL DEFAULT 0,
                error TEXT,
                CHECK(start_date <= end_date)
            )
            """,
            """
            CREATE TABLE group_pageviews (
                run_id INTEGER NOT NULL REFERENCES group_pageview_runs(id),
                entity_id INTEGER NOT NULL REFERENCES entities(id),
                page_title TEXT NOT NULL,
                start_date TEXT NOT NULL,
                end_date TEXT NOT NULL,
                total_views INTEGER NOT NULL CHECK(total_views >= 0),
                days_observed INTEGER NOT NULL CHECK(days_observed >= 0),
                source_url TEXT NOT NULL,
                response_json TEXT NOT NULL,
                response_sha256 TEXT NOT NULL CHECK(length(response_sha256)=64),
                fetched_at TEXT NOT NULL,
                PRIMARY KEY(run_id, entity_id),
                CHECK(start_date <= end_date)
            )
            """,
            "CREATE INDEX group_pageviews_entity_window_idx ON group_pageviews(entity_id,start_date,end_date,run_id)",
            """
            CREATE TABLE group_relevance_runs (
                id INTEGER PRIMARY KEY,
                pageview_run_id INTEGER NOT NULL REFERENCES group_pageview_runs(id),
                algorithm_version TEXT NOT NULL,
                youtube_report_json TEXT,
                youtube_report_sha256 TEXT,
                accepted_groups INTEGER NOT NULL,
                pageview_groups INTEGER NOT NULL,
                youtube_subscriber_groups INTEGER NOT NULL,
                youtube_view_groups INTEGER NOT NULL,
                created_at TEXT NOT NULL,
                CHECK(youtube_report_sha256 IS NULL OR length(youtube_report_sha256)=64),
                CHECK((youtube_report_json IS NULL)=(youtube_report_sha256 IS NULL)),
                CHECK(accepted_groups > 0 AND pageview_groups=accepted_groups),
                CHECK(youtube_subscriber_groups BETWEEN 0 AND accepted_groups),
                CHECK(youtube_view_groups BETWEEN 0 AND accepted_groups)
            )
            """,
            """
            CREATE TABLE group_relevance_scores (
                run_id INTEGER NOT NULL REFERENCES group_relevance_runs(id),
                entity_id INTEGER NOT NULL REFERENCES entities(id),
                pageviews INTEGER NOT NULL CHECK(pageviews >= 0),
                youtube_subscribers INTEGER CHECK(youtube_subscribers >= 0),
                youtube_views INTEGER CHECK(youtube_views >= 0),
                pageview_percentile INTEGER NOT NULL CHECK(pageview_percentile BETWEEN 0 AND 10000),
                subscriber_percentile INTEGER CHECK(subscriber_percentile BETWEEN 0 AND 10000),
                youtube_view_percentile INTEGER CHECK(youtube_view_percentile BETWEEN 0 AND 10000),
                relevance_score INTEGER NOT NULL CHECK(relevance_score BETWEEN 0 AND 10000),
                PRIMARY KEY(run_id, entity_id)
            )
            """,
            "CREATE INDEX group_relevance_scores_entity_idx ON group_relevance_scores(entity_id,run_id)",
        ),
    ),
    (
        9,
        "source_revision_wikitext",
        (
            """
            CREATE TABLE source_revision_wikitext (
                source_revision_id INTEGER PRIMARY KEY REFERENCES source_revisions(id),
                snapshot_path TEXT NOT NULL UNIQUE,
                content_sha256 TEXT NOT NULL CHECK(length(content_sha256) = 64),
                fetched_at TEXT NOT NULL
            )
            """,
        ),
    ),
    (
        10,
        "person_source_pages",
        (
            """
            CREATE TABLE person_source_pages (
                person_entity_id INTEGER NOT NULL REFERENCES entities(id),
                language TEXT NOT NULL CHECK(language = 'en'),
                requested_title TEXT NOT NULL,
                source_page_id INTEGER REFERENCES source_pages(id),
                source_revision_id INTEGER REFERENCES source_revisions(id),
                page_wikidata_id TEXT,
                wikidata_snapshot_id INTEGER NOT NULL REFERENCES wikidata_entity_snapshots(id),
                collection_run_id INTEGER NOT NULL REFERENCES collection_runs(id),
                state TEXT NOT NULL CHECK(state IN ('accepted', 'rejected')),
                reason TEXT,
                checked_at TEXT NOT NULL,
                PRIMARY KEY(person_entity_id, language),
                CHECK(
                    (state = 'accepted' AND source_page_id IS NOT NULL
                     AND source_revision_id IS NOT NULL AND reason IS NULL)
                    OR (state = 'rejected' AND reason IS NOT NULL)
                )
            )
            """,
            "CREATE INDEX person_source_pages_revision_idx ON person_source_pages(source_revision_id)",
        ),
    ),
    (
        11,
        "fact_run_evidence_rules_version",
        (
            "ALTER TABLE fact_runs ADD COLUMN evidence_rules_version TEXT",
        ),
    ),
    (
        12,
        "release_discovery_discarded_candidates",
        (
            """ALTER TABLE release_discovery_groups ADD COLUMN candidates_discarded
            INTEGER NOT NULL DEFAULT 0 CHECK(candidates_discarded >= 0)""",
            """ALTER TABLE release_discovery_groups ADD COLUMN last_kept_wikidata_id TEXT
            CHECK(
                (candidates_discarded = 0 AND last_kept_wikidata_id IS NULL)
                OR (
                    candidates_discarded > 0
                    AND last_kept_wikidata_id IS NOT NULL
                    AND last_kept_wikidata_id GLOB 'Q[1-9]*'
                    AND substr(last_kept_wikidata_id, 2) NOT GLOB '*[^0-9]*'
                )
            )""",
        ),
    ),
    (
        13,
        "revision_timestamp_on_snapshots",
        (
            "ALTER TABLE source_revisions ADD COLUMN revision_timestamp TEXT",
            "ALTER TABLE wikidata_entity_snapshots ADD COLUMN revision_timestamp TEXT",
        ),
    ),
    (
        14,
        "entity_alias_pseudonym",
        (
            "ALTER TABLE entity_aliases RENAME TO entity_aliases_v13",
            """
            CREATE TABLE entity_aliases (
                id INTEGER PRIMARY KEY,
                entity_id INTEGER NOT NULL REFERENCES entities(id),
                name TEXT NOT NULL, language TEXT NOT NULL,
                alias_type TEXT NOT NULL CHECK(alias_type IN (
                    'label','alias','native_name','romanization','pseudonym'
                )),
                source_property TEXT,
                snapshot_id INTEGER NOT NULL REFERENCES wikidata_entity_snapshots(id),
                UNIQUE(entity_id, language, alias_type, name),
                CHECK(alias_type != 'pseudonym' OR source_property IS 'P742')
            )
            """,
            """
            INSERT INTO entity_aliases(
                id, entity_id, name, language, alias_type, source_property, snapshot_id
            )
            SELECT id, entity_id, name, language, alias_type, source_property, snapshot_id
            FROM entity_aliases_v13
            """,
            "DROP TABLE entity_aliases_v13",
        ),
    ),
)

def utc_now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")

def canonical_json(payload: Any) -> bytes:
    """Serialize JSON to the stable byte representation used for hashes."""
    return json.dumps(
        payload,
        ensure_ascii=False,
        allow_nan=False,
        sort_keys=True,
        separators=(",", ":"),
    ).encode("utf-8")

def spreadsheet_safe(value: Any) -> Any:
    """Prevent external text from being interpreted as a spreadsheet formula."""
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return f"'{value}"
    return value

def apply_migrations(
    connection: sqlite3.Connection,
    migrations: Sequence[Migration] = MIGRATIONS,
) -> None:
    """Apply each pending migration in its own transaction."""
    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        )
        """
    )
    connection.commit()
    applied = {
        row[0]
        for row in connection.execute("SELECT version FROM schema_migrations")
    }
    for version, name, statements in migrations:
        if version in applied:
            continue
        foreign_keys = bool(connection.execute("PRAGMA foreign_keys").fetchone()[0])
        if version == 6 and foreign_keys:
            connection.execute("PRAGMA foreign_keys = OFF")
        try:
            connection.execute("BEGIN IMMEDIATE")
            for statement in statements:
                connection.execute(statement)
            connection.execute(
                "INSERT INTO schema_migrations(version, name, applied_at) VALUES (?, ?, ?)",
                (version, name, utc_now()),
            )
            if version == 6:
                violations = connection.execute("PRAGMA foreign_key_check").fetchall()
                if violations:
                    raise sqlite3.IntegrityError(f"migration 6 foreign key violations: {violations}")
            connection.commit()
        except Exception:
            connection.rollback()
            raise
        finally:
            if version == 6 and foreign_keys:
                connection.execute("PRAGMA foreign_keys = ON")

class SnapshotStore:
    """Write and verify gzip-compressed JSON snapshots.

    A snapshot that a database references is immutable: reading it checks the
    SHA-256 stored with the reference. A write that finds a file with different
    content at an unreferenced path moves that file to ``ORPHAN_DIR`` and then
    writes the new snapshot.
    """

    ORPHAN_DIR = ".orphans"

    _SAFE_SEGMENT = re.compile(r"^(?!\.\.?$)[A-Za-z0-9._-]+$")
    _ENTITY_ID = re.compile(r"^Q[1-9][0-9]*$")

    def __init__(self, raw_dir: Path) -> None:
        self.raw_dir = raw_dir

    def relative_path(
        self,
        provider: str,
        language: str,
        page_id: int,
        revision_id: int,
    ) -> Path:
        if not self._SAFE_SEGMENT.fullmatch(provider):
            raise ValueError(f"invalid snapshot provider: {provider!r}")
        if not self._SAFE_SEGMENT.fullmatch(language):
            raise ValueError(f"invalid snapshot language: {language!r}")
        if page_id < 1 or revision_id < 1:
            raise ValueError("snapshot page and revision IDs must be positive")
        return Path(provider) / language / str(page_id) / f"{revision_id}.json.gz"

    def entity_relative_path(
        self,
        provider: str,
        profile: str,
        entity_id: str,
        revision_id: int,
    ) -> Path:
        if not self._SAFE_SEGMENT.fullmatch(provider):
            raise ValueError(f"invalid snapshot provider: {provider!r}")
        if not self._SAFE_SEGMENT.fullmatch(profile):
            raise ValueError(f"invalid snapshot profile: {profile!r}")
        if not self._ENTITY_ID.fullmatch(entity_id):
            raise ValueError(f"invalid snapshot entity ID: {entity_id!r}")
        if revision_id < 1:
            raise ValueError("snapshot revision IDs must be positive")
        return Path(provider) / profile / entity_id / f"{revision_id}.json.gz"

    def write(
        self,
        provider: str,
        language: str,
        page_id: int,
        revision_id: int,
        content: bytes,
    ) -> tuple[str, str]:
        relative_path = self.relative_path(provider, language, page_id, revision_id)
        return self._write(relative_path, content)

    def write_entity(
        self,
        provider: str,
        profile: str,
        entity_id: str,
        revision_id: int,
        content: bytes,
    ) -> tuple[str, str]:
        relative_path = self.entity_relative_path(
            provider, profile, entity_id, revision_id
        )
        return self._write(relative_path, content)

    def write_discovery(self, run_id: int, content: bytes) -> tuple[str, str]:
        if run_id < 1:
            raise ValueError("discovery run ID must be positive")
        digest = hashlib.sha256(content).hexdigest()
        return self._write(
            Path("wikidata") / "release-discovery-v1" / str(run_id) / f"{digest}.json.gz",
            content,
        )

    def _contained(self, relative_path: str | Path) -> Path:
        path = self.raw_dir / relative_path
        if not path.resolve().is_relative_to(self.raw_dir.resolve()):
            raise SnapshotPathError(f"snapshot path {str(relative_path)!r} is outside the raw directory")
        return path

    def _write(self, relative_path: Path, content: bytes) -> tuple[str, str]:
        target = self._contained(relative_path)
        digest = hashlib.sha256(content).hexdigest()

        if target.exists():
            try:
                self.verify(relative_path.as_posix(), digest)
                return relative_path.as_posix(), digest
            except SnapshotPathError:
                raise
            except SnapshotIntegrityError:
                self._quarantine(relative_path, digest)

        target.parent.mkdir(parents=True, exist_ok=True)
        compressed = gzip.compress(content, mtime=0)
        temporary_path: Path | None = None
        try:
            with tempfile.NamedTemporaryFile(
                mode="wb",
                dir=target.parent,
                prefix=f".{target.name}.",
                delete=False,
            ) as temporary:
                temporary_path = Path(temporary.name)
                temporary.write(compressed)
                temporary.flush()
                os.fsync(temporary.fileno())
            os.replace(temporary_path, target)
            self._sync_directory(target.parent)
        finally:
            if temporary_path is not None and temporary_path.exists():
                temporary_path.unlink()
        return relative_path.as_posix(), digest

    def _quarantine(self, relative_path: Path, expected_digest: str) -> Path:
        target = self.raw_dir / relative_path
        existing_digest = hashlib.sha256(target.read_bytes()).hexdigest()
        quarantine = (
            self.raw_dir
            / self.ORPHAN_DIR
            / relative_path.parent
            / f"{relative_path.name}.{existing_digest}.orphan"
        )
        quarantine.parent.mkdir(parents=True, exist_ok=True)
        os.replace(target, quarantine)
        self._sync_directory(quarantine.parent)
        self._sync_directory(target.parent)
        sys.stderr.write(
            f"WARNING: snapshot {relative_path.as_posix()} differs from the new "
            f"content (SHA-256 {expected_digest}); moved the existing file to "
            f"{quarantine}\n"
        )
        return quarantine

    @staticmethod
    def _sync_directory(directory: Path) -> None:
        if os.name != "posix":
            return

        flags = os.O_RDONLY | getattr(os, "O_DIRECTORY", 0)
        directory_fd = os.open(directory, flags)
        try:
            os.fsync(directory_fd)
        finally:
            os.close(directory_fd)

    def read(self, relative_path: str, expected_digest: str) -> bytes:
        """Return decompressed snapshot bytes after checking their hash.

        ``relative_path`` comes from the database. A path that resolves
        outside ``raw_dir``, through ``..``, an absolute path or a symbolic
        link, is refused before anything is read.
        """
        path = self._contained(relative_path)
        try:
            content = gzip.decompress(path.read_bytes())
        except (OSError, EOFError, zlib.error) as exc:
            raise SnapshotIntegrityError(f"cannot read snapshot {relative_path}") from exc
        actual_digest = hashlib.sha256(content).hexdigest()
        if actual_digest != expected_digest:
            raise SnapshotIntegrityError(
                f"snapshot hash mismatch for {relative_path}: "
                f"expected {expected_digest}, got {actual_digest}"
            )
        return content

    def verify(self, relative_path: str, expected_digest: str) -> None:
        self.read(relative_path, expected_digest)

class Repository:
    def __init__(self, database_path: Path, raw_dir: Path | None = None) -> None:
        database_path.parent.mkdir(parents=True, exist_ok=True)
        self.connection = sqlite3.connect(database_path)
        self.connection.row_factory = sqlite3.Row
        self.connection.execute("PRAGMA foreign_keys = ON")
        self.snapshots = SnapshotStore(raw_dir or database_path.parent / "raw")
        self.extract_drifts: list[ExtractDrift] = []
        self._apply_migrations()

    def __enter__(self) -> Repository:
        return self

    def __exit__(self, *_args: object) -> None:
        self.connection.close()

    def _apply_migrations(self) -> None:
        applied = {
            int(row["version"])
            for row in self.connection.execute("SELECT version FROM schema_migrations")
        } if self._has_schema_migrations_table() else set()
        apply_migrations(self.connection)
        if 13 not in applied:
            self.backfill_revision_timestamps()

    def _has_schema_migrations_table(self) -> bool:
        row = self.connection.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='schema_migrations'"
        ).fetchone()
        return row is not None

    def backfill_revision_timestamps(self) -> int:
        """Fill ``revision_timestamp`` from local snapshots without Wikimedia calls.

        Rows already probed (non-NULL column) are left alone. A snapshot with
        no usable timestamp is marked with the empty string so later opens do
        not read it again.
        """
        updated = 0
        wiki_rows = self.connection.execute(
            """
            SELECT id, snapshot_path, content_sha256
            FROM source_revisions
            WHERE revision_timestamp IS NULL
            """
        ).fetchall()
        for row in wiki_rows:
            timestamp = self._timestamp_from_snapshot(
                row["snapshot_path"], row["content_sha256"]
            )
            self.connection.execute(
                "UPDATE source_revisions SET revision_timestamp=? WHERE id=?",
                (
                    timestamp if timestamp is not None else MISSING_REVISION_TIMESTAMP,
                    row["id"],
                ),
            )
            updated += 1
        entity_rows = self.connection.execute(
            """
            SELECT id, snapshot_path, content_sha256
            FROM wikidata_entity_snapshots
            WHERE revision_timestamp IS NULL
            """
        ).fetchall()
        for row in entity_rows:
            timestamp = self._timestamp_from_snapshot(
                row["snapshot_path"], row["content_sha256"]
            )
            self.connection.execute(
                "UPDATE wikidata_entity_snapshots SET revision_timestamp=? WHERE id=?",
                (
                    timestamp if timestamp is not None else MISSING_REVISION_TIMESTAMP,
                    row["id"],
                ),
            )
            updated += 1
        if updated:
            self.connection.commit()
        return updated

    def _timestamp_from_snapshot(
        self, snapshot_path: str, content_sha256: str
    ) -> str | None:
        try:
            content = self.snapshots.read(snapshot_path, content_sha256)
            payload = json.loads(content)
        except (OSError, SnapshotIntegrityError, TypeError, json.JSONDecodeError):
            return None
        return revision_timestamp_from_payload(payload)

    def start_run(self, category: str) -> int:
        cursor = self.connection.execute(
            "INSERT INTO collection_runs(category, started_at, status) VALUES (?, ?, 'running')",
            (category, utc_now()),
        )
        self.connection.commit()
        return int(cursor.lastrowid)

    def _record_collection_issues(self, issues: list[tuple[int, int, str, str, str]]) -> None:
        if not issues:
            return
        self.connection.executemany(
            """
            INSERT INTO collection_issues(
                collection_run_id, external_page_id, title, issue_code, detail
            ) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(collection_run_id, external_page_id, issue_code) DO NOTHING
            """,
            issues,
        )

    def _has_classification_input_changed(
        self, provider: str, language: str, page: Page
    ) -> bool:
        previous_page = self.connection.execute(
            """
            SELECT title, wikidata_id, is_redirect, is_disambiguation
            FROM source_pages
            WHERE provider=? AND language=? AND external_page_id=?
            """,
            (provider, language, page.page_id),
        ).fetchone()
        if previous_page is None:
            return False
        return bool(
            previous_page["title"] != page.title
            or previous_page["wikidata_id"] != page.wikidata_id
            or bool(previous_page["is_redirect"]) != page.is_redirect
            or bool(previous_page["is_disambiguation"]) != page.is_disambiguation
        )

    def _get_existing_revision(self, provider: str, language: str, page: Page) -> sqlite3.Row | None:
        return self.connection.execute(
            """
            SELECT sr.id, sr.snapshot_path, sr.content_sha256
            FROM source_revisions sr
            JOIN source_pages sp ON sp.id = sr.source_page_id
            WHERE sp.provider=? AND sp.language=? AND sp.external_page_id=?
              AND sr.external_revision_id=?
            """,
            (provider, language, page.page_id, page.revision_id),
        ).fetchone()

    def _verify_existing_snapshot(
        self,
        existing: sqlite3.Row,
        digest: str,
        page: Page,
        payload: dict,
        provider: str,
        language: str,
    ) -> ExtractDrift | None:
        if existing["content_sha256"] == digest:
            self.snapshots.verify(existing["snapshot_path"], digest)
            return None
        stored = self.snapshots.read(
            existing["snapshot_path"], existing["content_sha256"]
        )
        try:
            stored_payload = json.loads(stored)
        except (TypeError, json.JSONDecodeError) as exc:
            raise SnapshotIntegrityError(
                f"revision {page.revision_id} of page {page.page_id} "
                "has an invalid snapshot"
            ) from exc
        stored_content = _revision_content(stored_payload)
        if stored_content is None or stored_content[:2] != (page.page_id, page.revision_id):
            raise SnapshotIntegrityError(
                f"revision {page.revision_id} of page {page.page_id} "
                "has an invalid snapshot"
            )
        fetched_content = _revision_content(payload)
        if fetched_content is None or fetched_content[:2] != stored_content[:2]:
            raise SnapshotIntegrityError(
                f"revision {page.revision_id} of page {page.page_id} changed content"
            )
        if fetched_content == stored_content:
            return None
        return ExtractDrift(
            provider,
            language,
            page.page_id,
            page.revision_id,
            _text_sha256(stored_content[2]),
            _text_sha256(fetched_content[2]),
        )

    def _upsert_source_page(self, run_id: int, provider: str, language: str, page: Page, fetched_at: str) -> int:
        self.connection.execute(
            """
            INSERT INTO source_pages(
                provider, language, external_page_id, title, canonical_url,
                extract, revision_id, fetched_at, last_run_id, wikidata_id,
                is_redirect, is_disambiguation
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(provider, language, external_page_id) DO UPDATE SET
                title=excluded.title, canonical_url=excluded.canonical_url,
                extract=excluded.extract, revision_id=excluded.revision_id,
                fetched_at=excluded.fetched_at, last_run_id=excluded.last_run_id,
                wikidata_id=excluded.wikidata_id,
                is_redirect=excluded.is_redirect,
                is_disambiguation=excluded.is_disambiguation
            """,
            (
                provider, language, page.page_id, page.title, page.canonical_url,
                page.extract, page.revision_id, fetched_at, run_id, page.wikidata_id,
                int(page.is_redirect), int(page.is_disambiguation),
            ),
        )
        return self.connection.execute(
            "SELECT id FROM source_pages WHERE provider=? AND language=? AND external_page_id=?",
            (provider, language, page.page_id),
        ).fetchone()["id"]

    def _write_new_revision(
        self, provider: str, language: str, page: Page, content: bytes, digest: str, source_page_id: int, fetched_at: str
    ) -> int:
        snapshot_path, _ = self.snapshots.write(
            provider, language, page.page_id, page.revision_id, content
        )
        timestamp = revision_timestamp_from_payload(page.source_payload)
        cursor = self.connection.execute(
            """
            INSERT INTO source_revisions(
                source_page_id, external_revision_id, snapshot_path,
                content_sha256, fetched_at, revision_timestamp
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                source_page_id,
                page.revision_id,
                snapshot_path,
                digest,
                fetched_at,
                timestamp if timestamp is not None else MISSING_REVISION_TIMESTAMP,
            ),
        )
        return int(cursor.lastrowid)

    def _upsert_catalog_entry(
        self, source_page_id: int, source_revision_id: int, page: Page, fetched_at: str, classification_input_changed: bool
    ) -> None:
        self.connection.execute(
            """
        INSERT INTO catalog_entries(
            source_page_id, source_revision_id, analyzed_wikidata_id,
            state, rejection_reason, type_check_id, classifier_version,
            classified_at
        ) VALUES (?, ?, ?, 'candidate', NULL, NULL, 'pending', ?)
        ON CONFLICT(source_page_id) DO UPDATE SET
            source_revision_id=excluded.source_revision_id,
            analyzed_wikidata_id=excluded.analyzed_wikidata_id,
            state='candidate', rejection_reason=NULL, type_check_id=NULL,
            classifier_version='pending', classified_at=excluded.classified_at
        WHERE catalog_entries.source_revision_id != excluded.source_revision_id
           OR catalog_entries.analyzed_wikidata_id IS NOT excluded.analyzed_wikidata_id
           OR ?
            """,
            (
                source_page_id,
                source_revision_id,
                page.wikidata_id,
                fetched_at,
                int(classification_input_changed),
            ),
        )

    def stored_page_payload(
        self, provider: str, language: str, page_id: int, revision_id: int
    ) -> dict[str, Any] | None:
        """Return the stored snapshot of a page revision, or ``None`` if none is stored.

        The snapshot is read through its SHA-256, so a corrupt or replaced
        file raises ``SnapshotIntegrityError`` as a repeated fetch would in
        ``save_pages``. A snapshot that does not hold this page and revision,
        or holds no extract, raises the same error. The incremental collection
        builds the page from it instead of downloading the same revision again.
        """
        existing = self.connection.execute(
            """
            SELECT sr.snapshot_path, sr.content_sha256
            FROM source_revisions sr
            JOIN source_pages sp ON sp.id = sr.source_page_id
            WHERE sp.provider=? AND sp.language=? AND sp.external_page_id=?
              AND sr.external_revision_id=?
            """,
            (provider, language, page_id, revision_id),
        ).fetchone()
        if existing is None:
            return None
        content = self.snapshots.read(existing["snapshot_path"], existing["content_sha256"])
        try:
            payload = json.loads(content)
        except (TypeError, json.JSONDecodeError) as exc:
            raise SnapshotIntegrityError(
                f"revision {revision_id} of page {page_id} has an invalid snapshot"
            ) from exc
        fields = _revision_content(payload)
        if fields is None or fields[:2] != (page_id, revision_id):
            raise SnapshotIntegrityError(
                f"revision {revision_id} of page {page_id} has an invalid snapshot"
            )
        return payload

    def stored_type_check(self, wikidata_id: str, revision_id: int) -> tuple[str, ...] | None:
        """Return the P31 values stored for this QID and revision, or ``None``."""
        row = self.connection.execute(
            """
            SELECT instance_of_json FROM wikidata_type_checks
            WHERE wikidata_id=? AND external_revision_id=?
            """,
            (wikidata_id, revision_id),
        ).fetchone()
        if row is None:
            return None
        return tuple(json.loads(row["instance_of_json"]))

    @rebuild_phases.timed(rebuild_phases.STORAGE)
    def save_pages(
        self,
        run_id: int,
        pages: Iterable[Page],
        provider: str = "wikipedia",
        language: str = "en",
        create_catalog_entries: bool = True,
    ) -> int:
        """Store each page revision as a snapshot and return how many were kept.

        A missing page and a page whose extract exceeds ``MAX_EXTRACT_BYTES``
        are recorded in ``collection_issues`` and skipped: no snapshot, page
        row or catalog entry is written for them, and what an earlier run
        stored stays as it was. Group, release and person collection all save
        through this method. Group and release evidence read the extract back
        from the snapshot written here. A caller that looks up the stored row
        afterwards must refuse an oversize page first, as ``_page_rejection``
        does.

        A stored revision whose extract came back different (``ExtractDrift``)
        is recorded as ``extract_drift``, appended to ``extract_drifts`` and
        skipped the same way. Its revision row and snapshot already exist, so
        a caller that looks the revision up finds them and reads the stored
        extract, the one its evidence already cites.
        """
        fetched_at = utc_now()
        saved = 0
        issues = []
        regular_pages = []
        for page in pages:
            if page.is_missing:
                issues.append((run_id, page.page_id, page.title, "missing_page", "No source revision was available"))
            elif page.is_extract_oversize:
                issues.append((
                    run_id, page.page_id, page.title, EXTRACT_OVERSIZE,
                    (
                        f"Extract of revision {page.revision_id} has {page.extract_bytes} "
                        f"UTF-8 bytes; the limit is {MAX_EXTRACT_BYTES}"
                    ),
                ))
            else:
                regular_pages.append(page)

        self._record_collection_issues(issues)

        for page in regular_pages:
            if page.revision_id is None:
                raise ValueError(f"page {page.page_id} has no revision ID")
            payload = page.source_payload or {
                "pageid": page.page_id,
                "title": page.title,
                "canonicalurl": page.canonical_url,
                "extract": page.extract,
                "revisions": [{"revid": page.revision_id}],
            }
            content = canonical_json(payload)
            digest = hashlib.sha256(content).hexdigest()

            classification_input_changed = self._has_classification_input_changed(provider, language, page)
            existing = self._get_existing_revision(provider, language, page)

            if existing is not None:
                drift = self._verify_existing_snapshot(
                    existing, digest, page, payload, provider, language
                )
                if drift is not None:
                    self._record_collection_issues(
                        [(run_id, page.page_id, page.title, EXTRACT_DRIFT, drift.detail)]
                    )
                    if drift not in self.extract_drifts:
                        self.extract_drifts.append(drift)
                    continue

            source_page_id = self._upsert_source_page(run_id, provider, language, page, fetched_at)

            if existing is None:
                source_revision_id = self._write_new_revision(provider, language, page, content, digest, source_page_id, fetched_at)
            else:
                source_revision_id = int(existing["id"])

            self.connection.execute(
                """
                INSERT INTO collection_run_revisions(collection_run_id, source_revision_id)
                VALUES (?, ?)
                ON CONFLICT(collection_run_id, source_revision_id) DO NOTHING
                """,
                (run_id, source_revision_id),
            )
            if create_catalog_entries:
                self._upsert_catalog_entry(source_page_id, source_revision_id, page, fetched_at, classification_input_changed)
            saved += 1
        return saved

    def catalog_entries_for_classification(self) -> list[sqlite3.Row]:
        return self.connection.execute(
            """
            SELECT ce.source_page_id, ce.source_revision_id, sp.title,
                   ce.analyzed_wikidata_id AS wikidata_id,
                   sp.is_redirect, sp.is_disambiguation
            FROM catalog_entries ce
            JOIN source_pages sp ON sp.id = ce.source_page_id
            ORDER BY sp.provider, sp.language, sp.external_page_id
            """
        ).fetchall()

    def start_catalog_run(self, classifier_version: str) -> int:
        cursor = self.connection.execute(
            """
            INSERT INTO catalog_runs(classifier_version, started_at, status)
            VALUES (?, ?, 'running')
            """,
            (classifier_version, utc_now()),
        )
        self.connection.commit()
        return int(cursor.lastrowid)

    @rebuild_phases.timed(rebuild_phases.STORAGE)
    def complete_catalog_run(
        self,
        run_id: int,
        accepted: int,
        rejected: int,
        pending: int,
    ) -> None:
        self.connection.execute(
            """
            UPDATE catalog_runs
            SET completed_at=?, status='completed', accepted=?, rejected=?, pending=?
            WHERE id=?
            """,
            (utc_now(), accepted, rejected, pending, run_id),
        )
        self.connection.commit()

    def fail_catalog_run(self, run_id: int, error: str) -> None:
        self.connection.rollback()
        self.connection.execute(
            """
            UPDATE catalog_runs
            SET completed_at=?, status='failed', error=?
            WHERE id=?
            """,
            (utc_now(), error[:1000], run_id),
        )
        self.connection.commit()

    @rebuild_phases.timed(rebuild_phases.STORAGE)
    def save_type_check(
        self,
        wikidata_id: str,
        revision_id: int,
        instance_of: Sequence[str],
    ) -> int:
        instance_of_json = json.dumps(
            sorted(set(instance_of)), separators=(",", ":")
        )
        existing = self.connection.execute(
            """
            SELECT id, instance_of_json FROM wikidata_type_checks
            WHERE wikidata_id=? AND external_revision_id=?
            """,
            (wikidata_id, revision_id),
        ).fetchone()
        if existing is not None:
            if existing["instance_of_json"] != instance_of_json:
                raise SnapshotIntegrityError(
                    f"Wikidata revision {revision_id} of {wikidata_id} changed P31"
                )
            return int(existing["id"])
        self.connection.execute(
            """
            INSERT INTO wikidata_type_checks(
                wikidata_id, external_revision_id, instance_of_json, fetched_at
            ) VALUES (?, ?, ?, ?)
            """,
            (wikidata_id, revision_id, instance_of_json, utc_now()),
        )
        row = self.connection.execute(
            """
            SELECT id FROM wikidata_type_checks
            WHERE wikidata_id=? AND external_revision_id=?
            """,
            (wikidata_id, revision_id),
        ).fetchone()
        return int(row["id"])

    @rebuild_phases.timed(rebuild_phases.STORAGE)
    def set_catalog_decision(
        self,
        source_page_id: int,
        source_revision_id: int,
        state: str,
        classifier_version: str,
        rejection_reason: str | None = None,
        type_check_id: int | None = None,
    ) -> None:
        if state not in {"accepted", "rejected"}:
            raise ValueError(f"invalid final catalog state: {state}")
        if (state == "rejected") != (rejection_reason is not None):
            raise ValueError("only rejected entries require a rejection reason")
        cursor = self.connection.execute(
            """
            UPDATE catalog_entries
            SET state=?, rejection_reason=?, type_check_id=?,
                classifier_version=?, classified_at=?
            WHERE source_page_id=? AND source_revision_id=?
            """,
            (
                state,
                rejection_reason,
                type_check_id,
                classifier_version,
                utc_now(),
                source_page_id,
                source_revision_id,
            ),
        )
        if cursor.rowcount != 1:
            raise RuntimeError("catalog candidate changed during classification")

    @rebuild_phases.timed(rebuild_phases.STORAGE)
    def export_catalog_csv(self, output_path: Path) -> int:
        rows = self.connection.execute(
            """
            SELECT sp.provider, sp.language, sp.external_page_id AS pageid,
                   sp.title, sp.canonical_url, sp.wikidata_id, sp.revision_id,
                   ce.state, ce.rejection_reason, ce.classifier_version,
                   wt.external_revision_id AS wikidata_revision_id,
                   wt.instance_of_json
            FROM catalog_entries ce
            JOIN source_pages sp ON sp.id = ce.source_page_id
            LEFT JOIN wikidata_type_checks wt ON wt.id = ce.type_check_id
            ORDER BY sp.provider, sp.language, sp.external_page_id
            """
        ).fetchall()
        output_path.parent.mkdir(parents=True, exist_ok=True)
        fieldnames = (
            "provider",
            "language",
            "pageid",
            "title",
            "canonical_url",
            "wikidata_id",
            "revision_id",
            "state",
            "rejection_reason",
            "classifier_version",
            "wikidata_revision_id",
            "instance_of_json",
        )
        with output_path.open("w", encoding="utf-8", newline="") as output:
            writer = csv.DictWriter(output, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(
                {
                    key: spreadsheet_safe(value)
                    for key, value in dict(row).items()
                }
                for row in rows
            )
        return len(rows)

    @rebuild_phases.timed(rebuild_phases.STORAGE)
    def complete_run(self, run_id: int, pages_collected: int) -> None:
        self.connection.execute(
            "UPDATE collection_runs SET completed_at=?, status='completed', pages_collected=? WHERE id=?",
            (utc_now(), pages_collected, run_id),
        )
        self.connection.commit()

    def fail_run(self, run_id: int, error: str) -> None:
        self.connection.rollback()
        self.connection.execute(
            "UPDATE collection_runs SET completed_at=?, status='failed', error=? WHERE id=?",
            (utc_now(), error[:1000], run_id),
        )
        self.connection.commit()

    def accepted_group_pages(self) -> list[sqlite3.Row]:
        """Return canonical English Wikipedia pages for accepted quiz groups."""
        return self.connection.execute(
            """
            SELECT e.id AS entity_id, e.wikidata_id, MIN(sp.title) AS page_title
            FROM entities e
            JOIN catalog_entity_links cel ON cel.entity_id=e.id
            JOIN source_pages sp ON sp.id=cel.source_page_id
            JOIN catalog_entries ce ON ce.source_page_id=sp.id
            WHERE e.entity_type='group' AND ce.state='accepted'
              AND sp.provider='wikipedia' AND sp.language='en'
            GROUP BY e.id, e.wikidata_id
            ORDER BY e.wikidata_id
            """
        ).fetchall()

    def start_group_pageview_run(self, start_date: str, end_date: str, groups: int) -> int:
        cursor = self.connection.execute(
            """INSERT INTO group_pageview_runs(
                language,access,agent,start_date,end_date,started_at,status,groups_requested
            ) VALUES ('en','all-access','user',?,?,?,'running',?)""",
            (start_date, end_date, utc_now(), groups),
        )
        self.connection.commit()
        return int(cursor.lastrowid)

    def save_group_pageviews(
        self, run_id: int, entity_id: int, page_title: str, start_date: str,
        end_date: str, total_views: int, days_observed: int, source_url: str,
        response_json: str, response_sha256: str,
    ) -> None:
        self.connection.execute(
            """INSERT INTO group_pageviews(
                run_id,entity_id,page_title,start_date,end_date,total_views,days_observed,
                source_url,response_json,response_sha256,fetched_at
            ) VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            (run_id, entity_id, page_title, start_date, end_date, total_views,
             days_observed, source_url, response_json, response_sha256, utc_now()),
        )
        self.connection.commit()

    def complete_group_pageview_run(self, run_id: int, groups_collected: int) -> None:
        self.connection.execute(
            """UPDATE group_pageview_runs SET completed_at=?,status='completed',
               groups_collected=? WHERE id=?""",
            (utc_now(), groups_collected, run_id),
        )
        self.connection.commit()

    def fail_group_pageview_run(self, run_id: int, error: str) -> None:
        self.connection.rollback()
        self.connection.execute(
            "UPDATE group_pageview_runs SET completed_at=?,status='failed',error=? WHERE id=?",
            (utc_now(), error[:1000], run_id),
        )
        self.connection.commit()
