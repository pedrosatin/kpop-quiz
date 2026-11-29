"""CLI for collecting K-pop source pages."""

import argparse
import os
import signal
import sys
import threading
from collections.abc import Sequence
from datetime import datetime, timezone
from pathlib import Path

from . import rebuild_phases, workflow_commands
from .catalog import classify_catalog
from .collector import collect_category
from .exit_codes import EXIT_DETERMINISTIC, EXIT_OK, EXIT_TRANSIENT
from .fact_limits import (
    MAX_INFOBOX_WIKITEXT_BYTES,
    MAX_MATCHING_NAMES,
    MAX_MEMBERS_PER_GROUP,
    MAX_MEMBERS_PER_RUN,
    FactTruncation,
)
from .fact_pipeline import extract_facts
from .http_request import DEFAULT_USER_AGENT
from .mediawiki import MaxlagBudget, MediaWikiClient, MediaWikiError
from .person_evidence import PERSON_BIRTH_FIELDS
from .person_pages import last_collection_at
from .reports import export_fact_coverage_csv, export_release_coverage_csv
from .quiz_utils import reference_date_today
from .release_discovery import (
    MAX_CANDIDATES_PER_GROUP,
    MAX_GROUPS_PER_QUERY,
    TruncatedGroup,
    WikidataQueryClient,
    count_accepted_catalog_groups,
    discover_releases,
    rotated_release_group_offset,
)
from .release_pipeline import collect_release_facts
from .revision_reuse import IncrementalWikidataClient
from .storage import ExtractDrift, Repository, SnapshotIntegrityError
from .wikidata import WikidataEntityClient, WikidataTypeClient

DEFAULT_CATEGORY = "Category:K-pop music groups"
DEFAULT_DATABASE = Path(__file__).resolve().parent.parent / "data" / "kpop.db"
MAX_DRIFT_PAGES_IN_ANNOTATION = 20
DEFAULT_DATABASE_PERSON_PREDICATES = frozenset({"born_on"})

def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description="Collect K-pop pages from Wikipedia")
    parser.add_argument("--category", default=DEFAULT_CATEGORY)
    parser.add_argument("--database", type=Path, default=DEFAULT_DATABASE)
    parser.add_argument(
        "--raw-dir",
        type=Path,
        help="Snapshot directory; defaults to a raw directory beside the database",
    )
    parser.add_argument(
        "--catalog-report",
        type=Path,
        help="CSV report path; defaults to catalog-report.csv beside the database",
    )
    parser.add_argument("--limit", type=int, help="Collect only the first N pages")
    parser.add_argument("--releases", action="store_true", help="Discover and confirm releases after fact extraction")
    parser.add_argument("--release-group-limit", type=int, default=MAX_GROUPS_PER_QUERY)
    parser.add_argument(
        "--release-group-offset",
        type=int,
        default=None,
        help=(
            "Skip this many accepted groups (ordered by Wikidata QID text) before the "
            "release discovery batch. Default 0 when --release-rotate is off"
        ),
    )
    parser.add_argument(
        "--release-rotate",
        action="store_true",
        help=(
            "Pick tonight's release discovery batch from the America/Sao_Paulo date so "
            "every accepted group appears once per cycle of "
            f"ceil(catalog / {MAX_GROUPS_PER_QUERY}) nights. Incompatible with "
            "--release-group-offset"
        ),
    )
    parser.add_argument("--release-report", type=Path, help="Release coverage CSV path; implies --releases")
    parser.add_argument(
        "--facts",
        action="store_true",
        help="Extract Wikidata facts for accepted catalog groups after classification",
    )
    parser.add_argument(
        "--facts-limit",
        type=int,
        help="Extract facts for at most N accepted groups; implies --facts",
    )
    parser.add_argument(
        "--facts-report",
        type=Path,
        help=(
            "Fact coverage CSV path; implies --facts. "
            "Defaults to facts-coverage.csv beside the database"
        ),
    )
    parser.add_argument(
        "--person-evidence",
        nargs="?",
        const=",".join(PERSON_BIRTH_FIELDS),
        type=_person_predicates,
        metavar="PREDICATES",
        help=(
            "Let the infobox of each person's Wikipedia page prove these birth predicates, "
            "comma-separated: born_on, born_in, or both, the default without a value (ADR 027). "
            "Off by default, and never implied by --facts or --releases. Without it, facts "
            "this rule already accepted are kept from the stored revisions and no new fact is "
            "accepted from it. Requires --facts, --facts-limit, --facts-report or --releases. "
            "The default database and its raw directory are refused unless "
            "--person-evidence-on-default-database is also given"
        ),
    )
    parser.add_argument(
        "--person-pages-max-age",
        type=int,
        metavar="DAYS",
        help=(
            "With --person-evidence, download person pages only when the last completed "
            "collection ended DAYS or more UTC days ago, or never ran; other runs check the "
            "predicates against the revisions that collection stored, with no request. "
            "Without it every run downloads them"
        ),
    )
    parser.add_argument(
        "--person-evidence-on-default-database",
        action="store_true",
        help=(
            "Confirm that --person-evidence may change the default database and raw "
            "directory, as the daily cron does. Accepted only for "
            f"{', '.join(sorted(DEFAULT_DATABASE_PERSON_PREDICATES))}"
        ),
    )
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument(
        "--full-refresh",
        dest="incremental",
        action="store_false",
        help="Download every page and entity again (the default)",
    )
    mode.add_argument(
        "--incremental",
        dest="incremental",
        action="store_true",
        help=(
            "Ask the current revision of every page and entity first and download only "
            "revisions without a stored snapshot; the others are read from the snapshot "
            "of that revision. Writes the same rows as a full run, except that an extract "
            "changed without a new revision (ADR 036) goes unseen"
        ),
    )
    parser.set_defaults(incremental=False)
    parser.add_argument("--user-agent", default=DEFAULT_USER_AGENT)
    return parser

def _person_predicates(text: str) -> frozenset[str]:
    names = [name.strip() for name in text.split(",")]
    unknown = [name for name in names if name not in PERSON_BIRTH_FIELDS]
    if unknown:
        raise argparse.ArgumentTypeError(
            f"expected {', '.join(PERSON_BIRTH_FIELDS)} or both, comma-separated; got {text!r}"
        )
    return frozenset(names)

def _check_person_evidence_target(args, run_facts: bool, database: Path, raw_dir: Path) -> None:
    if not args.person_evidence:
        if args.person_pages_max_age is not None or args.person_evidence_on_default_database:
            raise SystemExit(
                "--person-pages-max-age and --person-evidence-on-default-database "
                "need --person-evidence"
            )
        return
    if not run_facts:
        raise SystemExit(
            "--person-evidence needs the fact stage: add --facts, --facts-limit, "
            "--facts-report or --releases"
        )
    if args.person_pages_max_age is not None and args.person_pages_max_age < 1:
        raise SystemExit("--person-pages-max-age must be greater than zero")
    default_raw = DEFAULT_DATABASE.parent / "raw"
    if database.resolve() != DEFAULT_DATABASE.resolve() and raw_dir.resolve() != default_raw.resolve():
        return
    if not args.person_evidence_on_default_database:
        raise SystemExit(
            "--person-evidence refuses the default paths: pass --database (and --raw-dir) pointing "
            "at a copy of data/kpop.db and data/raw, or confirm the default database with "
            "--person-evidence-on-default-database"
        )
    outside = sorted(args.person_evidence - DEFAULT_DATABASE_PERSON_PREDICATES)
    if outside:
        raise SystemExit(
            f"--person-evidence-on-default-database accepts only "
            f"{', '.join(sorted(DEFAULT_DATABASE_PERSON_PREDICATES))}; "
            f"{', '.join(outside)} runs only on a copy"
        )

def _person_pages_due(repository: Repository, max_age_days: int | None) -> bool:
    if max_age_days is None:
        return True
    last = last_collection_at(repository.connection)
    if last is None:
        print("Person pages: no completed collection yet; collecting")
        return True
    age = (datetime.now(timezone.utc).date() - last.astimezone(timezone.utc).date()).days
    if age >= max_age_days:
        print(f"Person pages: last collection {last.date()} is {age} days old; collecting")
        return True
    print(
        f"Person pages: checking the revisions stored by the collection of {last.date()} "
        f"({age} days old, limit {max_age_days}); no request"
    )
    return False

def _print_birth_coverage(totals) -> None:
    for before, after in zip(totals.birth_before, totals.birth_after):
        print(
            f"Birth coverage {before.predicate}: "
            f"{_coverage(before)} -> {_coverage(after)}"
        )

def _coverage(row) -> str:
    return (
        f"{row.accepted}/{row.total} accepted ({row.accepted_by_person_page} by person page), "
        f"{row.rejected_for_evidence} rejected for evidence, "
        f"{row.rejected_by_person_page} rejected by person page"
    )

def report_truncated_groups(truncated: tuple[TruncatedGroup, ...]) -> None:
    """Warn about each group the per-group candidate limit cut; the run goes on.

    The message holds only the group QID, which comes from the database and
    passed ``build_query`` (``Q`` and ASCII digits without leading zeros), and
    counts: no text from the WDQS answer reaches the workflow command. The
    annotation is flushed at once: in GitHub Actions stdout is a pipe, so
    Python buffers it, and the SIGTERM of the rebuild script's attempt timeout
    would drop a buffered line.
    """
    for group in truncated:
        message = (
            f"WDQS returned {group.candidates} release candidates for group {group.group_id}; "
            f"kept the {group.kept} with the lowest QIDs and discarded {group.discarded}"
        )
        sys.stderr.write(f"WARNING: {message}\n")
        if os.environ.get("GITHUB_ACTIONS") == "true":
            workflow_commands.warning(message, title="Release candidates truncated")

def report_fact_truncations(truncations: tuple[FactTruncation, ...]) -> None:
    """Warn about each facts-stage cardinality cut; the run goes on (ADR 052)."""
    for item in truncations:
        if item.kind == "members_per_group":
            message = (
                f"group {item.subject_id} has {item.observed} has_member values; "
                f"kept the {item.kept} with the lowest QIDs and discarded {item.discarded}"
            )
            title = "Fact members per group truncated"
        elif item.kind == "members_per_run":
            message = (
                f"facts run saw {item.observed} distinct has_member values; "
                f"kept the {item.kept} with the lowest QIDs and discarded {item.discarded}"
            )
            title = "Fact members per run truncated"
        elif item.kind == "matching_names":
            message = (
                f"entity {item.subject_id} has {item.observed} evidence names; "
                f"kept {item.kept} and discarded {item.discarded}"
            )
            title = "Fact matching names truncated"
        elif item.kind == "infobox_wikitext":
            message = (
                f"page {item.subject_id} has {item.observed} bytes of wikitext; "
                f"skipped infobox evidence above {MAX_INFOBOX_WIKITEXT_BYTES} bytes"
            )
            title = "Fact infobox wikitext truncated"
        else:
            message = (
                f"facts cap {item.kind} on {item.subject_id}: "
                f"observed={item.observed} kept={item.kept}"
            )
            title = "Fact cardinality truncated"
        sys.stderr.write(f"WARNING: {message}\n")
        if os.environ.get("GITHUB_ACTIONS") == "true":
            workflow_commands.warning(message, title=title)

def report_release_stage_failure(exc: Exception) -> None:
    """Warn that release discovery failed after facts were already saved.

    The run exits 0 so the rebuild keeps the refreshed facts and the day can
    still publish from that database. Releases outside tonight's batch stay as
    they were; the failed batch is retried in a later rotation cycle.
    """
    message = (
        f"release discovery failed after facts were saved "
        f"({type(exc).__name__}: {exc}); keeping facts and skipping tonight's release batch"
    )
    sys.stderr.write(f"WARNING: {message}\n")
    sys.stderr.flush()
    if os.environ.get("GITHUB_ACTIONS") == "true":
        workflow_commands.warning(message, title="Release discovery skipped")

def report_extract_drift(drifts: Sequence[ExtractDrift]) -> None:
    """Warn about pages whose extract changed without a new revision; the run goes on.

    Each page kept the stored snapshot of its revision and was skipped
    (ADR 036). The messages hold the language code the CLI chose, page and
    revision IDs and SHA-256 digests: no page title or other text from the
    wiki reaches the workflow command. The annotation is flushed at once, for
    the reason ``report_truncated_groups`` gives.
    """
    if not drifts:
        return
    for drift in drifts:
        sys.stderr.write(
            f"WARNING: extract of {drift.language} page {drift.page_id:d} revision "
            f"{drift.revision_id:d} changed without a new revision; kept the stored "
            f"snapshot (extract SHA-256 {drift.stored_extract_sha256} stored, "
            f"{drift.fetched_extract_sha256} fetched)\n"
        )
    if os.environ.get("GITHUB_ACTIONS") == "true":
        listed = "; ".join(
            f"{drift.language} pageid {drift.page_id:d} revid {drift.revision_id:d}"
            for drift in drifts[:MAX_DRIFT_PAGES_IN_ANNOTATION]
        )
        more = len(drifts) - MAX_DRIFT_PAGES_IN_ANNOTATION
        if more > 0:
            listed += f"; and {more} more"
        workflow_commands.warning(
            f"{len(drifts)} page{'s' if len(drifts) > 1 else ''} kept the stored "
            f"snapshot of their revision: {listed}",
            title="Extract changed without a new revision",
        )

def _failure_exit_code(exc: Exception) -> int:
    if isinstance(exc, MediaWikiError) and exc.transient:
        return EXIT_TRANSIENT
    return EXIT_DETERMINISTIC

def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.limit is not None and args.limit < 1:
        raise SystemExit("--limit must be greater than zero")
    if not args.user_agent.strip():
        raise SystemExit("--user-agent must not be empty")
    if args.facts_limit is not None and args.facts_limit < 1:
        raise SystemExit("--facts-limit must be greater than zero")
    run_releases = args.releases or args.release_report is not None
    if not 1 <= args.release_group_limit <= MAX_GROUPS_PER_QUERY:
        raise SystemExit(f"--release-group-limit must be between 1 and {MAX_GROUPS_PER_QUERY}")
    if args.release_rotate and args.release_group_offset is not None:
        raise SystemExit("use --release-rotate or --release-group-offset, not both")
    if args.release_group_offset is not None and args.release_group_offset < 0:
        raise SystemExit("--release-group-offset must not be negative")
    run_facts = args.facts or args.facts_limit is not None or args.facts_report is not None or run_releases
    facts_report = args.facts_report or args.database.parent / "facts-coverage.csv"
    raw_dir = args.raw_dir or args.database.parent / "raw"
    _check_person_evidence_target(args, run_facts, args.database, raw_dir)
    catalog_report = args.catalog_report or args.database.parent / "catalog-report.csv"
    try:
        maxlag_budget = MaxlagBudget.from_environment(os.environ)
    except ValueError as exc:
        raise SystemExit(str(exc)) from None
    phase_log = rebuild_phases.PhaseLog()
    previous_handler = _exit_on_sigterm()
    try:
        with rebuild_phases.install(phase_log):
            return _run(args, maxlag_budget, run_facts, run_releases, facts_report, raw_dir, catalog_report)
    finally:
        for line in phase_log.report_lines():
            print(line, flush=True)
        if previous_handler is not None:
            signal.signal(signal.SIGTERM, previous_handler)

def _exit_on_sigterm():
    if threading.current_thread() is not threading.main_thread():
        return None

    def stop(signum, _frame):
        raise SystemExit(128 + signum)

    return signal.signal(signal.SIGTERM, stop)

def _run(args, maxlag_budget, run_facts, run_releases, facts_report, raw_dir, catalog_report) -> int:
    extraction = rebuild_phases.EXTRACTION
    storage = rebuild_phases.STORAGE
    try:
        with Repository(args.database, raw_dir=raw_dir) as repository, rebuild_phases.phase(extraction):
            incremental_wikidata = (
                IncrementalWikidataClient(
                    WikidataEntityClient(user_agent=args.user_agent, maxlag_budget=maxlag_budget),
                    repository,
                )
                if args.incremental
                else None
            )
            count = collect_category(
                MediaWikiClient(user_agent=args.user_agent, maxlag_budget=maxlag_budget),
                repository,
                args.category,
                args.limit,
                incremental=args.incremental,
            )
            stats = classify_catalog(
                repository,
                incremental_wikidata
                or WikidataTypeClient(user_agent=args.user_agent, maxlag_budget=maxlag_budget),
            )
            report_rows = repository.export_catalog_csv(catalog_report)
            fact_totals = fact_rows = None
            if run_facts:
                wikipedia = MediaWikiClient(user_agent=args.user_agent, maxlag_budget=maxlag_budget)
                collect_people = bool(args.person_evidence) and _person_pages_due(
                    repository, args.person_pages_max_age
                )
                fact_totals = extract_facts(
                    repository,
                    incremental_wikidata
                    or WikidataEntityClient(user_agent=args.user_agent, maxlag_budget=maxlag_budget),
                    group_limit=args.facts_limit,
                    wikitext_client=wikipedia,
                    person_client=wikipedia if collect_people else None,
                    person_predicates=args.person_evidence or (),
                )
                with rebuild_phases.phase(storage):
                    fact_rows = export_fact_coverage_csv(repository.connection, facts_report)
            release_totals = release_rows = discovery = None
            release_offset = args.release_group_offset
            release_skipped = False
            if run_releases:
                try:
                    if args.release_rotate:
                        accepted = count_accepted_catalog_groups(repository.connection)
                        rotate_date = reference_date_today()
                        release_offset = rotated_release_group_offset(
                            accepted,
                            args.release_group_limit,
                            rotate_date,
                        )
                        print(
                            f"Release rotation: offset {release_offset} of {accepted} accepted "
                            f"groups (limit {args.release_group_limit}, date {rotate_date})"
                        )
                    else:
                        release_offset = 0 if release_offset is None else release_offset
                    discovery = discover_releases(
                        repository,
                        WikidataQueryClient(user_agent=args.user_agent),
                        group_limit=args.release_group_limit,
                        group_offset=release_offset,
                    )
                    report_truncated_groups(discovery.truncated)
                    wikipedia_clients = {
                        language: MediaWikiClient(
                            api_url=f"https://{language}.wikipedia.org/w/api.php",
                            user_agent=args.user_agent,
                            language=language,
                            maxlag_budget=maxlag_budget,
                        )
                        for language in ("en", "pt", "ko")
                    }
                    release_totals = collect_release_facts(
                        repository,
                        incremental_wikidata
                        or WikidataEntityClient(user_agent=args.user_agent, maxlag_budget=maxlag_budget),
                        discovery.run_id,
                        wikipedia_clients=wikipedia_clients,
                    )
                    with rebuild_phases.phase(storage):
                        release_rows = export_release_coverage_csv(
                            repository.connection,
                            args.release_report or args.database.parent / "release-coverage.csv",
                        )
                except (MediaWikiError, ValueError) as exc:
                    if fact_totals is None or discovery is not None:
                        raise
                    report_release_stage_failure(exc)
                    release_totals = release_rows = discovery = None
                    release_skipped = True
            drifts = tuple(repository.extract_drifts)
    except (MediaWikiError, SnapshotIntegrityError, RuntimeError, ValueError) as exc:
        print(f"Pipeline failed: {type(exc).__name__}: {exc}")
        return _failure_exit_code(exc)
    print(f"Collected {count} pages into {args.database}; snapshots in {raw_dir}")
    print(
        f"Catalog: {stats.accepted} accepted, {stats.rejected} rejected, "
        f"{stats.pending} pending; {report_rows} rows in {catalog_report}"
    )
    if fact_totals is not None:
        print(
            f"Facts: {fact_totals.groups} groups, {fact_totals.entities} entities, "
            f"{fact_totals.batches} Wikidata batches; {fact_totals.accepted} accepted, "
            f"{fact_totals.rejected} rejected, {fact_totals.conflict} conflict, "
            f"{fact_totals.superseded} superseded, {fact_totals.stale} stale; "
            f"{fact_rows} rows in {facts_report}"
        )
        _print_birth_coverage(fact_totals)
        if fact_totals.truncations:
            report_fact_truncations(fact_totals.truncations)
            by_kind: dict[str, int] = {}
            for item in fact_totals.truncations:
                by_kind[item.kind] = by_kind.get(item.kind, 0) + 1
            parts = []
            if by_kind.get("members_per_group"):
                parts.append(
                    f"{by_kind['members_per_group']} group(s) truncated at "
                    f"{MAX_MEMBERS_PER_GROUP} members"
                )
            if by_kind.get("members_per_run"):
                parts.append(f"run truncated at {MAX_MEMBERS_PER_RUN} members")
            if by_kind.get("matching_names"):
                parts.append(
                    f"{by_kind['matching_names']} entit"
                    f"{'ies' if by_kind['matching_names'] != 1 else 'y'} truncated at "
                    f"{MAX_MATCHING_NAMES} evidence names"
                )
            if by_kind.get("infobox_wikitext"):
                parts.append(
                    f"{by_kind['infobox_wikitext']} page(s) skipped above "
                    f"{MAX_INFOBOX_WIKITEXT_BYTES} wikitext bytes"
                )
            print("Fact caps: " + "; ".join(parts))
    if release_totals is not None:
        print(
            f"Releases: {release_totals.groups} discovery groups, "
            f"{release_totals.entities} release entities saved; "
            f"{release_totals.accepted} accepted facts, "
            f"{release_totals.rejected} rejected, "
            f"{release_totals.conflict} conflict; "
            f"{release_rows} coverage rows"
        )
        truncated = len(discovery.truncated)
        if truncated:
            print(
                f"Release discovery: {truncated} group{'s' if truncated > 1 else ''} "
                f"truncated at {MAX_CANDIDATES_PER_GROUP} candidates"
            )
    elif release_skipped:
        print("Releases: skipped after discovery failure; earlier release facts kept")
    if drifts:
        report_extract_drift(drifts)
        print(
            f"Extract drift: {len(drifts)} page{'s' if len(drifts) > 1 else ''} "
            "kept the stored snapshot of an unchanged revision"
        )
    return EXIT_OK
