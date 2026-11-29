"""The person-infobox rule is opt-in, safe by default and never downgrades (ADR 027).

Every test runs offline on databases copied from one baseline, so the same
starting point is run with and without the option and the results compared.
"""

import contextlib
import copy
import io
import json
import re
import shutil
import sqlite3
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import MagicMock, patch

from kpop_scraping.cli import DEFAULT_DATABASE, build_parser, main
from kpop_scraping.exit_codes import EXIT_DETERMINISTIC
from kpop_scraping.fact_pipeline import extract_facts
from kpop_scraping.person_preservation import PersonEvidenceUnavailable
from kpop_scraping.storage import Repository

from tests.test_person_pages import PAGES, FixturePersonClient
from tests.wikidata_fixture import SUNYE, WENDY, YERI, FixtureWikidataClient, build_catalog, load_fixture

ROOT = Path(__file__).resolve().parent.parent
WORKFLOWS = ROOT / ".github" / "workflows"
CRON = WORKFLOWS / "daily-puzzles-cron.yml"
INFOBOX_FACTS = {(YERI, "born_on"), (WENDY, "born_on"), (WENDY, "born_in")}
BORN_ON_FACTS = {(YERI, "born_on"), (WENDY, "born_on")}


def cron_arguments(mode):
    text = CRON.read_text(encoding="utf-8").replace("\\\n", " ")
    command = re.search(r"python main\.py ([^;\n]*)", text)
    assert command is not None, "the cron no longer runs python main.py"
    assert '"$mode"' in command.group(1), "the cron no longer picks the mode by weekday"
    return command.group(1).replace('"$mode"', mode).split()


def without_database(arguments):
    position = arguments.index("--database")
    return arguments[:position] + arguments[position + 2:]


class ToleratingPersonClient(FixturePersonClient):
    """Serves the person pages and nothing else when it also stands in for the group wikitext."""

    def get_revision_wikitext(self, revision_ids):
        known = {spec["revid"] for spec in self.pages.values()}
        return super().get_revision_wikitext([r for r in revision_ids if r in known])


@contextlib.contextmanager
def database(path):
    connection = sqlite3.connect(path, isolation_level=None)
    try:
        yield connection
    finally:
        connection.close()


def facts(path):
    """Status, reason, flags and evidence of every birth fact, keyed by subject and predicate."""
    connection = sqlite3.connect(path)
    connection.row_factory = sqlite3.Row
    try:
        rows = connection.execute(
            """
            SELECT e.wikidata_id, f.predicate, f.status, f.status_reason,
                   f.quality_flags_json, fe.locator
            FROM facts f JOIN entities e ON e.id = f.subject_entity_id
            LEFT JOIN fact_evidence fe ON fe.fact_id = f.id
            WHERE f.predicate IN ('born_on', 'born_in')
            ORDER BY e.wikidata_id, f.predicate, fe.locator
            """
        ).fetchall()
    finally:
        connection.close()
    return {
        (row["wikidata_id"], row["predicate"]): (
            row["status"], row["status_reason"], row["quality_flags_json"], row["locator"]
        )
        for row in rows
    }


def accepted(snapshot):
    """Subject, predicate, evidence and flags of the accepted facts; their reasons do not exist."""
    return {key: value for key, value in snapshot.items() if value[0] == "accepted"}


def accepted_by_page(snapshot):
    return {key for key, value in snapshot.items() if value[0] == "accepted" and value[3]}


class GateTestCase(unittest.TestCase):
    def setUp(self):
        self.fixture = load_fixture()
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.base = self.root / "base"
        self.base.mkdir()
        with Repository(self.base / "kpop.db", raw_dir=self.base / "raw") as repository:
            build_catalog(repository, self.fixture)
            extract_facts(repository, FixtureWikidataClient(self.fixture))
        self.baseline = facts(self.base / "kpop.db")

    def copy_of(self, source, name):
        target = self.root / name
        shutil.copytree(source, target)
        return target

    def run_facts(self, directory, person_client=None, fixture=None, predicates=None):
        with Repository(directory / "kpop.db", raw_dir=directory / "raw") as repository:
            return extract_facts(
                repository,
                FixtureWikidataClient(fixture or self.fixture),
                person_client=person_client,
                person_predicates=predicates,
            )

    def opted_in(self, name="opted-in"):
        copy_dir = self.copy_of(self.base, name)
        self.totals = self.run_facts(copy_dir, FixturePersonClient())
        return copy_dir


class BeforeAndAfterTest(GateTestCase):
    def test_baseline_accepts_nothing_from_a_person_page(self):
        self.assertEqual(accepted_by_page(self.baseline), set())
        self.assertNotIn("accepted", {value[0] for value in self.baseline.values()})

    def test_opt_in_on_a_copy_accepts_and_reports_before_and_after_coverage(self):
        copy_dir = self.opted_in()
        after = facts(copy_dir / "kpop.db")
        before_rows = {row.predicate: row for row in self.totals.birth_before}
        after_rows = {row.predicate: row for row in self.totals.birth_after}
        self.assertEqual(accepted_by_page(after), INFOBOX_FACTS)
        self.assertEqual(
            (before_rows["born_on"].accepted, before_rows["born_on"].accepted_by_person_page),
            (0, 0),
        )
        self.assertEqual(after_rows["born_on"].accepted_by_person_page, 2)
        self.assertEqual(after_rows["born_in"].accepted_by_person_page, 1)
        self.assertGreater(after_rows["born_on"].accepted, before_rows["born_on"].accepted)
        self.assertGreater(after_rows["born_on"].rejected_by_person_page, 0)
        # The baseline database is a different file and did not move.
        self.assertEqual(facts(self.base / "kpop.db"), self.baseline)

    def test_run_without_the_option_on_the_baseline_changes_nothing(self):
        copy_dir = self.copy_of(self.base, "default")
        totals = self.run_facts(copy_dir)
        self.assertEqual(facts(copy_dir / "kpop.db"), self.baseline)
        self.assertEqual(totals.birth_before, totals.birth_after)
        with database(copy_dir / "kpop.db") as connection:
            pages = connection.execute("SELECT COUNT(*) FROM person_source_pages").fetchone()[0]
        self.assertEqual(pages, 0)

    def test_later_run_without_the_option_keeps_every_accepted_fact_and_uses_no_network(self):
        opted_in = self.opted_in()
        audited = facts(opted_in / "kpop.db")
        later = self.copy_of(opted_in, "later")
        with patch("socket.socket.connect", side_effect=AssertionError("network used")):
            totals = self.run_facts(later)
        # Accepted facts keep status, flags and evidence. A fact the page rejected
        # stays rejected and only falls back to the reason it had before the rule.
        self.assertEqual(accepted(facts(later / "kpop.db")), accepted(audited))
        self.assertEqual(
            {key for key, value in facts(later / "kpop.db").items() if value[0] == "rejected"},
            {key for key, value in audited.items() if value[0] == "rejected"},
        )
        self.assertEqual(
            facts(later / "kpop.db")[(SUNYE, "born_on")][:2], ("rejected", "missing_evidence")
        )
        self.assertEqual(accepted_by_page(facts(later / "kpop.db")), INFOBOX_FACTS)
        self.assertEqual(
            [(row.accepted, row.accepted_by_person_page) for row in totals.birth_before],
            [(row.accepted, row.accepted_by_person_page) for row in totals.birth_after],
        )
        self.assertEqual(totals.birth_after[0].accepted_by_person_page, 2)

    def test_repeating_the_run_without_the_option_is_stable(self):
        opted_in = self.opted_in()
        self.run_facts(opted_in)
        once = facts(opted_in / "kpop.db")
        self.run_facts(opted_in)
        self.assertEqual(facts(opted_in / "kpop.db"), once)

    def test_option_off_does_not_collect_or_accept_a_new_statement_from_a_stored_page(self):
        opted_in = self.opted_in()
        later = self.copy_of(opted_in, "later")
        # Wendy's born_in looks like a statement the rule never accepted.
        with database(later / "kpop.db") as connection:
            fact_id = connection.execute(
                """
                SELECT f.id FROM facts f JOIN entities e ON e.id = f.subject_entity_id
                WHERE e.wikidata_id = ? AND f.predicate = 'born_in'
                """,
                (WENDY,),
            ).fetchone()[0]
            connection.execute("DELETE FROM fact_evidence WHERE fact_id = ?", (fact_id,))
            connection.execute("DELETE FROM facts WHERE id = ?", (fact_id,))
        self.run_facts(later)
        after = facts(later / "kpop.db")
        self.assertEqual(after[(WENDY, "born_in")][:2], ("rejected", "missing_evidence"))
        self.assertIsNone(after[(WENDY, "born_in")][3])
        self.assertEqual(after[(WENDY, "born_on")][0], "accepted")
        self.assertEqual(after[(YERI, "born_on")][0], "accepted")

    def test_a_changed_wikidata_value_is_not_a_downgrade(self):
        opted_in = self.opted_in()
        changed = copy.deepcopy(self.fixture)
        changed["subject_profile"][YERI]["lastrevid"] += 1
        claim = changed["subject_profile"][YERI]["claims"]["P569"][0]
        claim["mainsnak"]["datavalue"]["value"]["time"] = "+1999-03-06T00:00:00Z"
        claim["references"] = []
        self.run_facts(opted_in, fixture=changed)
        after = facts(opted_in / "kpop.db")
        self.assertEqual(after[(YERI, "born_on")][:2], ("rejected", "wikipedia_value_differs"))

    def test_a_new_page_revision_changes_a_fact_only_when_the_option_is_on(self):
        opted_in = self.opted_in()
        edited = {title: dict(spec) for title, spec in PAGES.items()}
        edited["Yeri (singer)"].update(
            revid=91103,
            wikitext=PAGES["Yeri (singer)"]["wikitext"].replace("|1999|3|5", "|1999|3|6"),
        )
        off = self.copy_of(opted_in, "off")
        self.run_facts(off)
        self.assertEqual(facts(off / "kpop.db")[(YERI, "born_on")][0], "accepted")
        self.run_facts(opted_in, ToleratingPersonClient(edited))
        self.assertEqual(
            facts(opted_in / "kpop.db")[(YERI, "born_on")][:2],
            ("rejected", "wikipedia_value_differs"),
        )


class FailClosedTest(GateTestCase):
    def assertRefused(self, directory, pattern):
        before = facts(directory / "kpop.db")
        with self.assertRaisesRegex(PersonEvidenceUnavailable, pattern):
            self.run_facts(directory)
        self.assertEqual(facts(directory / "kpop.db"), before)
        with database(directory / "kpop.db") as connection:
            last = connection.execute(
                "SELECT status FROM fact_runs ORDER BY id DESC LIMIT 1"
            ).fetchone()[0]
        self.assertEqual(last, "failed")

    def test_lost_wikitext_snapshot_fails_the_run_and_keeps_the_facts(self):
        directory = self.opted_in()
        with database(directory / "kpop.db") as connection:
            paths = [
                row[0]
                for row in connection.execute(
                    """
                    SELECT w.snapshot_path FROM source_revision_wikitext w
                    JOIN source_revisions sr ON sr.id = w.source_revision_id
                    WHERE sr.external_revision_id = 91003
                    """
                )
            ]
        self.assertEqual(len(paths), 1)
        (directory / "raw" / paths[0]).unlink()
        self.assertRefused(directory, "cannot be read")

    def test_missing_wikitext_row_fails_the_run(self):
        directory = self.opted_in()
        with database(directory / "kpop.db") as connection:
            connection.execute(
                """
                DELETE FROM source_revision_wikitext WHERE source_revision_id IN (
                    SELECT id FROM source_revisions WHERE external_revision_id = 91003)
                """
            )
        self.assertRefused(directory, "is not stored")

    def test_identity_that_no_longer_holds_fails_instead_of_downgrading(self):
        directory = self.opted_in()
        with database(directory / "kpop.db") as connection:
            connection.execute("UPDATE source_pages SET is_redirect = 1 WHERE external_page_id = 9003")
        self.assertRefused(directory, "would lose their evidence")

    def test_two_revisions_for_one_person_fail_the_run(self):
        directory = self.opted_in()
        with database(directory / "kpop.db") as connection:
            other = connection.execute(
                "SELECT id FROM source_revisions WHERE external_revision_id = 91001"
            ).fetchone()[0]
            connection.execute(
                """
                UPDATE fact_evidence SET source_revision_id = ?
                WHERE fact_id = (SELECT f.id FROM facts f JOIN entities e ON e.id = f.subject_entity_id
                                 WHERE e.wikidata_id = ? AND f.predicate = 'born_on')
                """,
                (other, WENDY),
            )
        self.assertRefused(directory, "two page revisions")

    def test_the_same_run_with_the_option_on_does_not_fail(self):
        directory = self.opted_in()
        with database(directory / "kpop.db") as connection:
            connection.execute("UPDATE source_pages SET is_redirect = 1 WHERE external_page_id = 9003")
        self.run_facts(directory, FixturePersonClient())
        self.assertEqual(facts(directory / "kpop.db")[(YERI, "born_on")][0], "accepted")


class PredicateScopeTest(GateTestCase):
    def requested_titles(self, client):
        return {title for call in client.title_calls for title in call}

    def test_born_on_scope_accepts_only_born_on_and_asks_only_for_its_people(self):
        everything = FixturePersonClient()
        self.run_facts(self.copy_of(self.base, "both"), everything)
        client = FixturePersonClient()
        copy_dir = self.copy_of(self.base, "born-on")
        self.run_facts(copy_dir, client, predicates={"born_on"})
        after = facts(copy_dir / "kpop.db")
        self.assertEqual(accepted_by_page(after), BORN_ON_FACTS)
        self.assertEqual(after[(WENDY, "born_in")][:2], self.baseline[(WENDY, "born_in")][:2])
        self.assertIsNone(after[(WENDY, "born_in")][3])
        self.assertIn("Nayeon", self.requested_titles(everything))
        self.assertNotIn("Nayeon", self.requested_titles(client))
        self.assertLess(self.requested_titles(client), self.requested_titles(everything))

    def test_stored_pages_prove_born_on_without_a_request(self):
        collected = self.copy_of(self.base, "collected")
        self.run_facts(collected, FixturePersonClient(), predicates={"born_on"})
        with database(collected / "kpop.db") as connection:
            fact_id = connection.execute(
                """
                SELECT f.id FROM facts f JOIN entities e ON e.id = f.subject_entity_id
                WHERE e.wikidata_id = ? AND f.predicate = 'born_on'
                """,
                (YERI,),
            ).fetchone()[0]
            connection.execute("DELETE FROM fact_evidence WHERE fact_id = ?", (fact_id,))
            connection.execute("DELETE FROM facts WHERE id = ?", (fact_id,))
        off = self.copy_of(collected, "off")
        with patch("socket.socket.connect", side_effect=AssertionError("network used")):
            self.run_facts(collected, predicates={"born_on"})
            self.run_facts(off)
        self.assertEqual(accepted_by_page(facts(collected / "kpop.db")), BORN_ON_FACTS)
        self.assertEqual(accepted_by_page(facts(off / "kpop.db")), {(WENDY, "born_on")})

    def collected_born_on(self):
        collected = self.copy_of(self.base, "collected")
        self.run_facts(collected, FixturePersonClient(), predicates={"born_on"})
        self.assertIn((YERI, "born_on"), accepted_by_page(facts(collected / "kpop.db")))
        return collected

    def assertStoredCheckRefused(self, directory, pattern):
        before = facts(directory / "kpop.db")
        with patch("socket.socket.connect", side_effect=AssertionError("network used")):
            with self.assertRaisesRegex(PersonEvidenceUnavailable, pattern):
                self.run_facts(directory, predicates={"born_on"})
        self.assertEqual(facts(directory / "kpop.db"), before)

    def test_stored_check_fails_when_the_kept_page_of_an_accepted_fact_is_gone(self):
        directory = self.collected_born_on()
        with database(directory / "kpop.db") as connection:
            deleted = connection.execute(
                """
                DELETE FROM person_source_pages WHERE person_entity_id =
                    (SELECT id FROM entities WHERE wikidata_id = ?)
                """,
                (YERI,),
            ).rowcount
        self.assertEqual(deleted, 1)
        self.assertStoredCheckRefused(directory, f"{YERI} has no accepted page")

    def test_stored_check_fails_when_the_kept_page_is_no_longer_the_persons_own(self):
        directory = self.collected_born_on()
        with database(directory / "kpop.db") as connection:
            connection.execute("UPDATE source_pages SET is_redirect = 1 WHERE external_page_id = 9003")
        self.assertStoredCheckRefused(directory, f"{YERI} kept page .* now a redirect")

    def test_stored_check_before_any_collection_accepts_nothing(self):
        copy_dir = self.copy_of(self.base, "never-collected")
        with patch("socket.socket.connect", side_effect=AssertionError("network used")):
            self.run_facts(copy_dir, predicates={"born_on"})
        self.assertEqual(facts(copy_dir / "kpop.db"), self.baseline)
        with database(copy_dir / "kpop.db") as connection:
            pages = connection.execute("SELECT COUNT(*) FROM person_source_pages").fetchone()[0]
        self.assertEqual(pages, 0)

    def test_born_in_accepted_on_a_copy_is_kept_when_only_born_on_is_enabled(self):
        opted_in = self.opted_in()
        audited = facts(opted_in / "kpop.db")
        self.run_facts(opted_in, FixturePersonClient(), predicates={"born_on"})
        self.assertEqual(accepted(facts(opted_in / "kpop.db")), accepted(audited))
        self.run_facts(opted_in, predicates={"born_on"})
        self.assertEqual(accepted(facts(opted_in / "kpop.db")), accepted(audited))

    def test_born_in_evidenced_by_another_revision_fails_closed(self):
        opted_in = self.opted_in()
        before = facts(opted_in / "kpop.db")
        edited = {title: dict(spec) for title, spec in PAGES.items()}
        edited["Wendy (singer)"]["revid"] = 91102
        with self.assertRaisesRegex(PersonEvidenceUnavailable, "not the page revision"):
            self.run_facts(opted_in, ToleratingPersonClient(edited), predicates={"born_on"})
        self.assertEqual(facts(opted_in / "kpop.db"), before)

    def test_unknown_predicate_is_refused(self):
        with self.assertRaisesRegex(ValueError, "person_predicates accepts only"):
            self.run_facts(self.copy_of(self.base, "unknown"), predicates={"member_of"})


class CliActivationTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.database = self.root / "copy" / "kpop.db"

    def run_main(self, arguments, environment=None):
        fact_totals = MagicMock(birth_before=(), birth_after=())
        patches = [
            patch("kpop_scraping.cli.Repository"),
            patch("kpop_scraping.cli.collect_category", return_value=0),
            patch("kpop_scraping.cli.classify_catalog"),
            patch("kpop_scraping.cli.extract_facts", return_value=fact_totals),
            patch("kpop_scraping.cli.export_fact_coverage_csv", return_value=0),
            patch("kpop_scraping.cli.discover_releases"),
            patch("kpop_scraping.cli.collect_release_facts"),
            patch("kpop_scraping.cli.export_release_coverage_csv", return_value=0),
            patch("kpop_scraping.cli.MediaWikiClient"),
            patch.dict("os.environ", environment or {}),
        ]
        with contextlib.ExitStack() as stack:
            mocks = [stack.enter_context(p) for p in patches]
            with contextlib.redirect_stdout(io.StringIO()):
                code = main(arguments)
        self.assertEqual(code, 0)
        return mocks[3]

    def test_person_pages_are_off_unless_the_flag_is_given(self):
        for arguments in (
            ["--facts"],
            ["--releases"],
            ["--facts", "--releases"],
            ["--facts-limit", "3"],
            ["--facts-report", "facts.csv"],
            ["--release-report", "releases.csv"],
        ):
            with self.subTest(arguments=arguments):
                extract = self.run_main(["--database", str(self.database), *arguments])
                self.assertIsNone(extract.call_args.kwargs["person_client"])

    def test_environment_does_not_activate_it(self):
        names = {
            "PERSON_EVIDENCE": "1",
            "KPOP_PERSON_EVIDENCE": "true",
            "KPOP_QUIZ_PERSON_EVIDENCE": "1",
            "QUIZ_PERSON_EVIDENCE": "true",
        }
        extract = self.run_main(["--database", str(self.database), "--facts", "--releases"], names)
        self.assertIsNone(extract.call_args.kwargs["person_client"])

    def test_the_flag_activates_it_on_a_copy_with_or_without_releases(self):
        for arguments in (["--facts"], ["--releases"], ["--facts-limit", "2"]):
            with self.subTest(arguments=arguments):
                extract = self.run_main(
                    ["--database", str(self.database), "--person-evidence", *arguments]
                )
                self.assertIsNotNone(extract.call_args.kwargs["person_client"])

    def test_the_flag_is_refused_on_the_default_database_and_raw_directory(self):
        for arguments in (
            ["--facts", "--person-evidence"],
            ["--facts", "--person-evidence", "--database", str(DEFAULT_DATABASE)],
            ["--facts", "--person-evidence", "--database", str(self.database), "--raw-dir",
             str(DEFAULT_DATABASE.parent / "raw")],
        ):
            with self.subTest(arguments=arguments), patch(
                "kpop_scraping.cli.Repository"
            ) as repository, patch("kpop_scraping.cli.extract_facts") as extract:
                with self.assertRaisesRegex(SystemExit, "refuses the default paths"):
                    main(arguments)
                repository.assert_not_called()
                extract.assert_not_called()

    def test_the_flag_needs_the_fact_stage(self):
        with self.assertRaisesRegex(SystemExit, "needs the fact stage"):
            main(["--database", str(self.database), "--person-evidence"])

    def test_the_flag_takes_the_predicates_it_enables(self):
        for value, expected in (
            ("", {"born_on", "born_in"}),
            ("=born_on", {"born_on"}),
            ("=born_in", {"born_in"}),
            ("=born_on,born_in", {"born_on", "born_in"}),
        ):
            with self.subTest(value=value):
                extract = self.run_main(
                    ["--database", str(self.database), "--facts", f"--person-evidence{value}"]
                )
                self.assertEqual(extract.call_args.kwargs["person_predicates"], expected)
                self.assertIsNotNone(extract.call_args.kwargs["person_client"])
        extract = self.run_main(["--database", str(self.database), "--facts"])
        self.assertEqual(extract.call_args.kwargs["person_predicates"], ())
        for value in ("member_of", "born_on,", "born_on;born_in"):
            with self.subTest(value=value), contextlib.redirect_stderr(io.StringIO()):
                with self.assertRaises(SystemExit):
                    main(["--database", str(self.database), "--facts", f"--person-evidence={value}"])

    def test_the_default_database_needs_the_confirmation_and_takes_only_born_on(self):
        confirm = "--person-evidence-on-default-database"
        extract = self.run_main(["--facts", "--person-evidence=born_on", confirm])
        self.assertEqual(extract.call_args.kwargs["person_predicates"], {"born_on"})
        for arguments in (
            ["--facts", "--person-evidence=born_on"],
            ["--facts", "--person-evidence", confirm],
            ["--facts", "--person-evidence=born_in", confirm],
            ["--facts", "--person-evidence=born_on,born_in", "--database", str(self.database),
             "--raw-dir", str(DEFAULT_DATABASE.parent / "raw"), confirm],
        ):
            with self.subTest(arguments=arguments), patch(
                "kpop_scraping.cli.Repository"
            ) as repository, patch("kpop_scraping.cli.extract_facts") as extract:
                with self.assertRaisesRegex(SystemExit, "default paths|runs only on a copy"):
                    main(arguments)
                repository.assert_not_called()
                extract.assert_not_called()

    def test_the_companion_flags_need_the_option(self):
        for arguments in (
            ["--facts", "--person-pages-max-age", "7"],
            ["--facts", "--person-evidence-on-default-database"],
        ):
            with self.subTest(arguments=arguments):
                with self.assertRaisesRegex(SystemExit, "need --person-evidence"):
                    main(["--database", str(self.database), *arguments])
        with self.assertRaisesRegex(SystemExit, "greater than zero"):
            main(["--database", str(self.database), "--facts", "--person-evidence",
                  "--person-pages-max-age", "0"])

    def test_max_age_collects_only_when_the_last_collection_is_old_enough(self):
        now = datetime.now(timezone.utc)
        arguments = ["--database", str(self.database), "--facts", "--person-evidence=born_on",
                     "--person-pages-max-age", "7"]
        for last, collects in ((None, True), (now - timedelta(days=8), True),
                               (now - timedelta(days=7), True), (now - timedelta(days=6), False),
                               (now, False)):
            with self.subTest(last=last), patch(
                "kpop_scraping.cli.last_collection_at", return_value=last
            ):
                extract = self.run_main(arguments)
                self.assertEqual(extract.call_args.kwargs["person_client"] is not None, collects)
                self.assertEqual(extract.call_args.kwargs["person_predicates"], {"born_on"})

    def test_only_the_daily_cron_passes_the_flag_and_only_for_born_on(self):
        others = "\n".join(
            path.read_text(encoding="utf-8") for path in WORKFLOWS.glob("*.yml")
            if path not in (CRON, WORKFLOWS / "refresh-retry.yml")
        )
        self.assertNotRegex(others, r"(?i)person[-_]evidence")
        code = [
            line for line in CRON.read_text(encoding="utf-8").splitlines()
            if not line.strip().startswith("#")
        ]
        self.assertNotRegex("\n".join(code), r"(?i)born[-_]in")
        for mode in ("--incremental", "--full-refresh"):
            with self.subTest(mode=mode):
                arguments = build_parser().parse_args(cron_arguments(mode))
                self.assertTrue(arguments.facts and arguments.releases)
                self.assertEqual(arguments.person_evidence, {"born_on"})
                self.assertEqual(arguments.person_pages_max_age, 7)
                self.assertTrue(arguments.person_evidence_on_default_database)
                self.assertEqual(arguments.database, Path("data/kpop.db"))

    def test_the_cron_command_is_accepted_on_the_default_database(self):
        arguments = without_database(cron_arguments("--incremental"))
        recent = datetime.now(timezone.utc) - timedelta(days=1)
        with patch("kpop_scraping.cli.last_collection_at", return_value=recent):
            extract = self.run_main(["--database", str(DEFAULT_DATABASE), *arguments])
        self.assertIsNone(extract.call_args.kwargs["person_client"])
        self.assertEqual(extract.call_args.kwargs["person_predicates"], {"born_on"})


class CliEndToEndTest(GateTestCase):
    """main() on database copies, with every client replaced by an offline fake."""

    def run_cli(self, directory, *flags):
        output = io.StringIO()
        release_totals = MagicMock(groups=0, entities=0, accepted=0, rejected=0, conflict=0)
        with contextlib.ExitStack() as stack:
            stack.enter_context(patch("kpop_scraping.cli.collect_category", return_value=0))
            classify = stack.enter_context(patch("kpop_scraping.cli.classify_catalog"))
            classify.return_value.accepted = classify.return_value.rejected = 0
            classify.return_value.pending = 0
            stack.enter_context(
                patch("kpop_scraping.cli.WikidataEntityClient", lambda **_: FixtureWikidataClient(self.fixture))
            )
            stack.enter_context(patch("kpop_scraping.cli.WikidataTypeClient"))
            stack.enter_context(patch("kpop_scraping.cli.WikidataQueryClient"))
            stack.enter_context(patch("kpop_scraping.cli.discover_releases"))
            stack.enter_context(patch("kpop_scraping.cli.export_release_coverage_csv", return_value=0))
            stack.enter_context(
                patch("kpop_scraping.cli.collect_release_facts", return_value=release_totals)
            )
            stack.enter_context(
                patch("kpop_scraping.cli.MediaWikiClient", lambda **_: self.new_client())
            )
            with contextlib.redirect_stdout(output):
                code = main(
                    ["--database", str(directory / "kpop.db"), "--raw-dir", str(directory / "raw"), *flags]
                )
        return code, output.getvalue()

    def new_client(self):
        client = ToleratingPersonClient()
        self.__dict__.setdefault("clients", []).append(client)
        return client

    def person_requests(self):
        clients, self.clients = self.__dict__.get("clients", []), []
        person_revisions = {spec["revid"] for spec in PAGES.values()}
        titles = sum(len(client.title_calls) for client in clients)
        revisions = sum(
            1 for client in clients for call in client.revision_calls
            if person_revisions.intersection(call)
        )
        return titles, revisions

    def test_cron_flags_collect_once_then_check_the_stored_pages_without_requests(self):
        cron = self.copy_of(self.base, "cron")
        flags = without_database(cron_arguments("--full-refresh"))
        code, output = self.run_cli(cron, *flags)
        self.assertEqual(code, 0, output)
        self.assertIn("no completed collection yet; collecting", output)
        self.assertGreater(self.person_requests()[0], 0)
        collected = facts(cron / "kpop.db")
        self.assertEqual(accepted_by_page(collected), BORN_ON_FACTS)
        self.assertIn("born_on: 0/6 accepted (0 by person page)", output)
        self.assertIn("-> 2/6 accepted (2 by person page)", output)

        for night in range(2):
            with self.subTest(night=night):
                code, output = self.run_cli(cron, *flags)
                self.assertEqual(code, 0, output)
                self.assertIn("no request", output)
                self.assertEqual(self.person_requests(), (0, 0))
                self.assertEqual(facts(cron / "kpop.db"), collected)

        with database(cron / "kpop.db") as connection:
            week_ago = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat(timespec="seconds")
            connection.execute("UPDATE collection_runs SET completed_at = ?", (week_ago,))
        code, output = self.run_cli(cron, *flags)
        self.assertEqual(code, 0, output)
        self.assertIn("days old; collecting", output)
        self.assertGreater(self.person_requests()[0], 0)
        self.assertEqual(accepted_by_page(facts(cron / "kpop.db")), BORN_ON_FACTS)

    def test_cron_command_then_opt_in_on_a_copy_then_cron_command_again(self):
        # What the cron does today, on the database it restored.
        cron = self.copy_of(self.base, "cron")
        code, output = self.run_cli(cron, "--facts", "--releases")
        self.assertEqual(code, 0, output)
        self.assertEqual(facts(cron / "kpop.db"), self.baseline)
        self.assertIn("born_on: 0/6 accepted (0 by person page)", output)
        self.assertNotIn("-> 2/6", output)

        # C-03 on an explicit copy.
        audit = self.copy_of(self.base, "audit")
        code, output = self.run_cli(audit, "--facts", "--releases", "--person-evidence")
        self.assertEqual(code, 0)
        self.assertEqual(accepted_by_page(facts(audit / "kpop.db")), INFOBOX_FACTS)
        self.assertIn("born_on: 0/6 accepted (0 by person page)", output)
        self.assertIn("-> 2/6 accepted (2 by person page)", output)
        self.assertIn("born_in: 0/3 accepted (0 by person page)", output)
        self.assertIn("-> 1/3 accepted (1 by person page)", output)
        self.assertEqual(facts(cron / "kpop.db"), self.baseline)

        # The default command on the audited copy keeps what the audit accepted.
        audited = facts(audit / "kpop.db")
        with patch("socket.socket.connect", side_effect=AssertionError("network used")):
            code, output = self.run_cli(audit, "--facts", "--releases")
        self.assertEqual(code, 0)
        self.assertEqual(accepted(facts(audit / "kpop.db")), accepted(audited))
        self.assertIn("born_on: 2/6 accepted (2 by person page)", output)
        self.assertIn("-> 2/6 accepted (2 by person page)", output)

    def test_default_command_on_an_audited_copy_fails_closed_when_evidence_is_lost(self):
        audit = self.copy_of(self.base, "audit")
        self.run_cli(audit, "--facts", "--person-evidence")
        audited = facts(audit / "kpop.db")
        with database(audit / "kpop.db") as connection:
            connection.execute("DELETE FROM source_revision_wikitext")
        code, output = self.run_cli(audit, "--facts", "--releases")
        self.assertEqual(code, EXIT_DETERMINISTIC)
        self.assertIn("Pipeline failed: PersonEvidenceUnavailable", output)
        self.assertEqual(facts(audit / "kpop.db"), audited)


if __name__ == "__main__":
    unittest.main()
