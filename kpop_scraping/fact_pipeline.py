"""Coordinate Wikidata collection, fact extraction, validation and persistence."""

from __future__ import annotations

from collections.abc import Collection, Iterable, Iterator, Mapping
from dataclasses import dataclass, field, replace
from itertools import islice

from .catalog import MUSICAL_GROUP_CLASSES
from .entities import company_names, extract_aliases, instance_of, matching_names
from .evidence import WikipediaPage, assess_references
from .fact_limits import (
    FactTruncation,
    cap_has_member_candidates,
    cap_matching_names,
    cap_member_ids,
    cap_pages_wikitext,
    record_issues,
)
from .fact_store import CatalogGroup, FactRunTotals, FactStore, count_statuses
from .facts import (
    ExtractedFacts,
    FactCandidate,
    country_value_ids,
    group_fact_candidates,
    member_ids,
    person_fact_candidates,
)
from .mediawiki import MAX_REVISIONS_PER_REQUEST, MediaWikiClient
from .person_evidence import PERSON_BIRTH_FIELDS
from .quiz_utils import require_present
from .person_pages import PersonPageRequest, collect_person_pages
from .revision_reuse import entity_batches
from .person_preservation import (
    PersonEvidenceUnavailable,
    PreservedFact,
    assert_none_downgraded,
    assert_stored_pages_hold,
    facts_with_person_evidence,
    load_preserved_pages,
    load_stored_person_pages,
    restrict_to,
    value_key,
)
from .storage import Repository
from .validation import FactDecision, ValidationContext, validate_facts
from .wikidata import (
    COUNTRY_PROFILE,
    LABEL_PROFILE,
    MAX_ENTITIES_PER_REQUEST,
    SUBJECT_PROFILE,
    EntityDocument,
    EntityProfile,
    WikidataEntityClient,
)

EXTRACTOR_VERSION = "wikidata-facts-v3"
HUMAN = "Q5"
COUNTRY_CLASSES = frozenset(
    {
        "Q6256",
        "Q3624078",
        "Q7275",
        "Q15634554",
        "Q1763527",
        "Q112099",
    }
)

@dataclass
class _Subject:
    wikidata_id: str
    entity_id: int
    snapshot_id: int
    candidates: tuple[FactCandidate, ...]

@dataclass
class _RunState:
    entity_ids: dict[str, int] = field(default_factory=dict)
    entity_types: dict[str, str] = field(default_factory=dict)
    names: dict[str, tuple[str, ...]] = field(default_factory=dict)
    label_names: dict[str, tuple[str, ...]] = field(default_factory=dict)
    person_pages: dict[str, PersonPageRequest] = field(default_factory=dict)
    subjects: list[_Subject] = field(default_factory=list)
    truncations: list[FactTruncation] = field(default_factory=list)
    preserved_members_by_subject: dict[str, set[str]] = field(default_factory=dict)
    batches: int = 0
    ignored: int = 0

def _needing(candidates: Iterable[FactCandidate], scope: frozenset[str]) -> Iterator[FactCandidate]:
    for candidate in candidates:
        if (
            candidate.predicate in scope
            and candidate.error is None
            and not assess_references(candidate.statement).evidence
        ):
            yield candidate

def _enwiki_title(payload: Mapping[str, object]) -> str | None:
    sitelinks = payload.get("sitelinks")
    link = sitelinks.get("enwiki") if isinstance(sitelinks, Mapping) else None
    title = link.get("title") if isinstance(link, Mapping) else None
    return title.strip() if isinstance(title, str) and title.strip() else None

def _batched(values: Iterable[str], size: int) -> Iterator[list[str]]:
    iterator = iter(values)
    while batch := list(islice(iterator, size)):
        yield batch

def extract_facts(
    repository: Repository,
    client: WikidataEntityClient,
    group_limit: int | None = None,
    batch_size: int = MAX_ENTITIES_PER_REQUEST,
    wikitext_client: MediaWikiClient | None = None,
    person_client: MediaWikiClient | None = None,
    person_predicates: Collection[str] | None = None,
) -> FactRunTotals:
    """Extract facts for accepted catalog groups and commit them atomically.

    With ``wikitext_client``, the wikitext of each group revision is collected
    once so the infobox rules can serve as evidence. ``person_predicates``
    names the birth predicates (``born_on``, ``born_in``) that the infobox of
    the person's own English Wikipedia page may prove (ADR 027); it defaults
    to both with ``person_client`` and to none without it. With
    ``person_client``, the page of each person whose fact of those predicates
    lacks a reliable reference is collected. Without it, the predicates are
    checked against the page revision each person kept in the last
    collection, with no request. Facts of the other predicates accept nothing
    new from that source; the ones it had already accepted are kept from the
    stored revision, and the run fails if one of them cannot be.
    """
    if group_limit is not None and group_limit < 1:
        raise ValueError("group_limit must be greater than zero")
    if not 1 <= batch_size <= MAX_ENTITIES_PER_REQUEST:
        raise ValueError(f"batch_size must be between 1 and {MAX_ENTITIES_PER_REQUEST}")
    if person_predicates is None:
        person_predicates = PERSON_BIRTH_FIELDS if person_client is not None else ()
    scope = frozenset(person_predicates)
    if not scope <= set(PERSON_BIRTH_FIELDS):
        raise ValueError(
            f"person_predicates accepts only {', '.join(sorted(PERSON_BIRTH_FIELDS))}"
        )
    store = FactStore(repository)
    birth_before = store.birth_coverage()
    run_id = store.start_run(EXTRACTOR_VERSION, group_limit)
    try:
        totals = _Run(
            store, client, run_id, batch_size, wikitext_client, person_client, scope
        ).execute(group_limit)
        totals = replace(
            totals, birth_before=birth_before, birth_after=store.birth_coverage()
        )
        missing_evidence = store.accepted_facts_without_evidence()
        if missing_evidence:
            raise RuntimeError(f"{missing_evidence} accepted facts have no evidence")
    except Exception as exc:
        store.fail_run(run_id, str(exc))
        raise
    store.complete_run(run_id, totals)
    return totals

class _Run:
    def __init__(
        self,
        store: FactStore,
        client: WikidataEntityClient,
        run_id: int,
        batch_size: int,
        wikitext_client: MediaWikiClient | None = None,
        person_client: MediaWikiClient | None = None,
        person_predicates: frozenset[str] = frozenset(),
    ) -> None:
        self.store = store
        self.client = client
        self.run_id = run_id
        self.batch_size = batch_size
        self.wikitext_client = wikitext_client
        self.person_client = person_client
        self.person_predicates = person_predicates
        self.state = _RunState()

    def execute(self, group_limit: int | None) -> FactRunTotals:
        state = self.state
        catalog = self.store.accepted_groups()
        catalog_by_id = {group.wikidata_id: group for group in catalog}
        groups = catalog if group_limit is None else catalog[:group_limit]
        known_groups = set(catalog_by_id)

        processed_groups = self._process_groups(groups)
        self._cap_group_memberships()
        group_candidates = [c for subject in state.subjects for c in subject.candidates]
        members, run_truncation = cap_member_ids(member_ids(group_candidates))
        if run_truncation is not None:
            state.truncations.append(run_truncation)
            self._drop_run_capped_members(set(members))
        self._process_members(members, known_groups)
        all_candidates = [c for subject in state.subjects for c in subject.candidates]

        reference_candidates = self._reference_groups(
            all_candidates, processed_groups, catalog_by_id
        )
        countries = self._resolve_values(all_candidates)
        pages = self._pages(processed_groups, all_candidates)
        person_pages, person_statements, preserved = self._person_evidence(all_candidates)
        pages, page_cuts = cap_pages_wikitext(pages)
        person_pages, person_cuts = cap_pages_wikitext(person_pages)
        state.truncations.extend(page_cuts)
        state.truncations.extend(person_cuts)
        record_issues(self.store, self.run_id, state.truncations)

        context = ValidationContext(
            names=state.names,
            predicate_names={"record_label": state.label_names},
            entity_types=state.entity_types,
            group_pages=pages,
            countries=frozenset(countries),
            person_pages=person_pages,
            person_evidence_statements=person_statements,
            person_evidence_predicates=self.person_predicates,
        )
        decisions = validate_facts(all_candidates, context, reference_candidates)
        self._record_observed_pages(decisions)
        by_statement = {d.candidate.statement.statement_id: d for d in decisions}
        assert_none_downgraded(preserved, by_statement)
        preserve_people = frozenset(
            qid
            for qids in state.preserved_members_by_subject.values()
            for qid in qids
        )
        for subject in state.subjects:
            self.store.save_facts(
                self.run_id,
                EXTRACTOR_VERSION,
                subject.entity_id,
                subject.snapshot_id,
                [by_statement[c.statement.statement_id] for c in subject.candidates],
                state.entity_ids,
                preserve_member_qids=frozenset(
                    state.preserved_members_by_subject.get(subject.wikidata_id, ())
                ),
            )
        processed_page_ids = {
            catalog_by_id[requested_id].source_page_id
            for requested_id in processed_groups
            if requested_id in catalog_by_id
        }
        unavailable_page_ids = {
            group.source_page_id
            for group in groups
            if group.source_page_id not in processed_page_ids
        }
        stale = self.store.mark_catalog_subjects_stale(
            self.run_id, unavailable_page_ids
        )
        stale += self.store.mark_stale_facts(
            self.run_id, preserve_person_qids=preserve_people
        )

        totals = count_statuses(decisions)
        return FactRunTotals(
            groups=len(processed_groups),
            entities=len(set(state.entity_ids.values())),
            batches=state.batches,
            accepted=totals["accepted"],
            rejected=totals["rejected"],
            conflict=totals["conflict"],
            superseded=totals["superseded"],
            ignored=state.ignored,
            stale=stale,
            truncations=tuple(state.truncations),
        )

    def _fetch(
        self,
        ids: list[str],
        profile: EntityProfile,
    ) -> dict[str, tuple[EntityDocument, int]]:
        found: dict[str, tuple[EntityDocument, int]] = {}
        batches = list(_batched(ids, self.batch_size))
        for result in entity_batches(self.client, batches, profile):
            self.state.batches += 1
            for document in result.documents:
                snapshot_id = self.store.save_entity_snapshot(
                    self.run_id, document, profile.name
                )
                found[document.requested_id] = (document, snapshot_id)
                if document.redirected:
                    self.store.record_issue(
                        self.run_id,
                        document.requested_id,
                        "entity_redirected",
                        f"resolved to {document.wikidata_id}",
                    )
            for missing_id in result.missing:
                self.store.record_issue(
                    self.run_id, missing_id, "entity_missing", "Wikidata returned no entity"
                )
        return found

    def _register(
        self,
        requested_id: str,
        document: EntityDocument,
        snapshot_id: int,
        profile: EntityProfile,
        entity_type: str,
        source_page_id: int | None = None,
    ) -> int:
        entity_id, stored_type = self.store.save_entity(
            document, snapshot_id, profile.name, entity_type, source_page_id
        )
        aliases = extract_aliases(document.payload)
        names, name_cut = cap_matching_names(
            matching_names(aliases),
            document.wikidata_id,
        )
        if name_cut is not None:
            self.state.truncations.append(name_cut)
        own_names = company_names(aliases)
        for key in {requested_id, document.wikidata_id}:
            self.state.entity_ids[key] = entity_id
            self.state.entity_types[key] = stored_type
            self.state.names[key] = names
            self.state.label_names[key] = tuple(n for n in names if n in own_names)
        return entity_id

    def _cap_group_memberships(self) -> None:
        for index, subject in enumerate(self.state.subjects):
            before = {
                candidate.value_id
                for candidate in subject.candidates
                if candidate.predicate == "has_member" and candidate.value_id
            }
            capped, cuts = cap_has_member_candidates(subject.candidates)
            if not cuts:
                continue
            after = {
                candidate.value_id
                for candidate in capped
                if candidate.predicate == "has_member" and candidate.value_id
            }
            self.state.preserved_members_by_subject.setdefault(
                subject.wikidata_id, set()
            ).update(before - after)
            self.state.truncations.extend(cuts)
            self.state.subjects[index] = _Subject(
                subject.wikidata_id,
                subject.entity_id,
                subject.snapshot_id,
                capped,
            )

    def _drop_run_capped_members(self, kept_members: set[str]) -> None:
        for index, subject in enumerate(self.state.subjects):
            kept: list[FactCandidate] = []
            dropped = False
            for candidate in subject.candidates:
                if (
                    candidate.predicate == "has_member"
                    and candidate.value_id
                    and candidate.value_id not in kept_members
                ):
                    self.state.preserved_members_by_subject.setdefault(
                        subject.wikidata_id, set()
                    ).add(candidate.value_id)
                    dropped = True
                else:
                    kept.append(candidate)
            if dropped:
                self.state.subjects[index] = _Subject(
                    subject.wikidata_id,
                    subject.entity_id,
                    subject.snapshot_id,
                    tuple(kept),
                )

    def _add_subject(
        self,
        document: EntityDocument,
        entity_id: int,
        snapshot_id: int,
        extracted: ExtractedFacts,
    ) -> None:
        self.state.ignored += extracted.ignored
        for issue in extracted.issues:
            self.store.record_issue(
                self.run_id,
                document.wikidata_id,
                "malformed_statement",
                f"{issue.property_id} {issue.statement_id or '-'}: {issue.detail}",
            )
        self.state.subjects.append(
            _Subject(document.wikidata_id, entity_id, snapshot_id, extracted.candidates)
        )

    def _process_groups(self, groups: list[CatalogGroup]) -> dict[str, str]:
        documents = self._fetch([group.wikidata_id for group in groups], SUBJECT_PROFILE)
        processed: dict[str, str] = {}
        for group in groups:
            if group.wikidata_id not in documents:
                continue
            document, snapshot_id = documents[group.wikidata_id]
            if document.wikidata_id in processed.values():
                self.store.link_catalog_entity(
                    self.run_id,
                    group.source_page_id,
                    group.wikidata_id,
                    document.wikidata_id,
                    self.state.entity_ids[document.wikidata_id],
                )
                self.store.record_issue(
                    self.run_id,
                    group.wikidata_id,
                    "duplicate_subject",
                    f"{document.wikidata_id} was already processed in this run",
                )
                continue
            entity_id = self._register(
                group.wikidata_id,
                document,
                snapshot_id,
                SUBJECT_PROFILE,
                "group",
                group.source_page_id,
            )
            self.store.link_catalog_entity(
                self.run_id,
                group.source_page_id,
                group.wikidata_id,
                document.wikidata_id,
                entity_id,
            )
            self._add_subject(
                document,
                entity_id,
                snapshot_id,
                group_fact_candidates(document.wikidata_id, document.payload),
            )
            processed[group.wikidata_id] = document.wikidata_id
        return processed

    def _process_members(self, member_qids: list[str], known_groups: set[str]) -> None:
        members = [qid for qid in member_qids if qid not in self.state.entity_ids]
        documents = self._fetch(members, SUBJECT_PROFILE)
        for qid in members:
            if qid not in documents:
                continue
            document, snapshot_id = documents[qid]
            classes = instance_of(document.payload)
            if HUMAN in classes:
                entity_id = self._register(qid, document, snapshot_id, SUBJECT_PROFILE, "person")
                title = _enwiki_title(document.payload)
                if title:
                    self.state.person_pages[document.wikidata_id] = PersonPageRequest(
                        document.wikidata_id, entity_id, snapshot_id, title
                    )
                self._add_subject(
                    document,
                    entity_id,
                    snapshot_id,
                    person_fact_candidates(document.wikidata_id, document.payload, known_groups),
                )
            elif classes & MUSICAL_GROUP_CLASSES:
                self._register(qid, document, snapshot_id, SUBJECT_PROFILE, "group")
            else:
                self.state.entity_types[qid] = "unsupported"

    def _reference_groups(
        self,
        candidates: list[FactCandidate],
        processed_groups: dict[str, str],
        catalog_by_id: dict[str, CatalogGroup],
    ) -> list[FactCandidate]:
        processed = set(processed_groups) | set(processed_groups.values())
        targets = sorted(
            {
                candidate.value_id
                for candidate in candidates
                if candidate.predicate == "member_of"
                and candidate.value_id
                and candidate.value_id not in processed
            }
        )
        documents = self._fetch(targets, SUBJECT_PROFILE)
        references: list[FactCandidate] = []
        for qid in targets:
            if qid not in documents:
                continue
            document, snapshot_id = documents[qid]
            catalog_group = catalog_by_id.get(qid)
            self._register(
                qid,
                document,
                snapshot_id,
                SUBJECT_PROFILE,
                "group",
                catalog_group.source_page_id if catalog_group else None,
            )
            extracted = group_fact_candidates(document.wikidata_id, document.payload)
            for issue in extracted.issues:
                self.store.record_issue(
                    self.run_id,
                    document.wikidata_id,
                    "malformed_statement",
                    f"{issue.property_id} {issue.statement_id or '-'}: {issue.detail}",
                )
            references.extend(c for c in extracted.candidates if c.predicate == "has_member")
        return references

    def _resolve_values(self, candidates: list[FactCandidate]) -> set[str]:
        state = self.state
        country_ids = sorted(country_value_ids(candidates) - set(state.entity_types))
        country_documents = self._fetch(country_ids, COUNTRY_PROFILE)
        countries: set[str] = set()
        for qid in country_ids:
            if qid not in country_documents:
                continue
            document, snapshot_id = country_documents[qid]
            self._register(qid, document, snapshot_id, COUNTRY_PROFILE, "place")
            if instance_of(document.payload) & COUNTRY_CLASSES:
                countries.update({qid, document.wikidata_id})

        value_roles: dict[str, str] = {}
        for candidate in candidates:
            value_type = candidate.spec.value_entity_type
            if (
                candidate.value_id
                and value_type not in {None, "person"}
                and candidate.value_id not in state.entity_types
            ):
                value_roles.setdefault(candidate.value_id, value_type)
        value_ids = sorted(value_roles)
        label_documents = self._fetch(value_ids, LABEL_PROFILE)
        for qid in value_ids:
            if qid in label_documents:
                document, snapshot_id = label_documents[qid]
                self._register(qid, document, snapshot_id, LABEL_PROFILE, value_roles[qid])
        return countries

    def _pages(
        self,
        processed_groups: dict[str, str],
        candidates: list[FactCandidate],
    ) -> dict[str, WikipediaPage]:
        page_keys = dict(processed_groups)
        for candidate in candidates:
            if candidate.predicate == "member_of" and candidate.value_id:
                page_keys.setdefault(candidate.value_id, candidate.value_id)
        self._collect_wikitext(page_keys)
        pages: dict[str, WikipediaPage] = {}
        for catalog_id in sorted(page_keys):
            page = self.store.group_page(catalog_id)
            if page is not None:
                pages[catalog_id] = page
                pages.setdefault(page_keys[catalog_id], page)
        return pages

    def _person_evidence(
        self, candidates: list[FactCandidate]
    ) -> tuple[dict[str, WikipediaPage], frozenset[str] | None, list[PreservedFact]]:
        scope = self.person_predicates
        if scope == frozenset(PERSON_BIRTH_FIELDS) and self.person_client is not None:
            needing = self._needing_person_page(candidates, scope)
            return self._collect(needing), None, []
        subjects = {candidate.subject_id for candidate in candidates}
        evidenced = restrict_to(facts_with_person_evidence(self.store.connection), subjects)
        preserved = [fact for fact in evidenced if fact.predicate not in scope]
        statements = frozenset(fact.statement_id for fact in preserved)
        pages = load_preserved_pages(self.store, preserved)
        if scope:
            needing = self._needing_person_page(candidates, scope)
            if self.person_client is not None:
                current = self._collect(needing)
            else:
                current = load_stored_person_pages(self.store, needing)
                guarded = self._guarded(candidates, evidenced, scope)
                assert_stored_pages_hold(
                    guarded,
                    current,
                    {qid: request.title for qid, request in self.state.person_pages.items()},
                )
                preserved.extend(guarded)
            for qid in sorted(needing & pages.keys()):
                page = current.get(qid)
                if page is None or page.source_revision_id != pages[qid].source_revision_id:
                    raise PersonEvidenceUnavailable(
                        f"{qid} has birth facts outside {', '.join(sorted(scope))} evidenced "
                        f"by revision {pages[qid].source_revision_id}, which is not the page "
                        "revision checked for the others; run with --person-evidence for "
                        "every predicate on a copy to settle them against one revision"
                    )
            pages.update(current)
        return pages, statements, preserved

    def _needing_person_page(
        self, candidates: list[FactCandidate], scope: frozenset[str]
    ) -> set[str]:
        return {candidate.subject_id for candidate in _needing(candidates, scope)}

    def _guarded(
        self,
        candidates: list[FactCandidate],
        evidenced: list[PreservedFact],
        scope: frozenset[str],
    ) -> list[PreservedFact]:
        values = {
            candidate.statement.statement_id: value_key(candidate)
            for candidate in _needing(candidates, scope)
        }
        return [
            fact
            for fact in evidenced
            if fact.predicate in scope and values.get(fact.statement_id) == fact.value
        ]

    def _collect(self, needing: set[str]) -> dict[str, WikipediaPage]:
        person_client = require_present(
            self.person_client, "person_client is required to collect person pages"
        )
        requests = [
            request
            for qid, request in self.state.person_pages.items()
            if qid in needing
        ]
        return collect_person_pages(self.store, person_client, requests)

    def _record_observed_pages(self, decisions: list[FactDecision]) -> None:
        for decision in decisions:
            observed = decision.observed
            if observed is None or decision.reason is None:
                continue
            self.store.record_issue(
                self.run_id,
                decision.candidate.subject_id,
                decision.reason,
                f"{decision.candidate.statement.statement_id}: "
                f"{observed.snippet} [{observed.locator}]",
            )

    def _collect_wikitext(self, page_keys: Mapping[str, str]) -> None:
        client = self.wikitext_client
        if client is None:
            return
        missing = self.store.group_revisions_without_wikitext(page_keys, client.language)
        for start in range(0, len(missing), MAX_REVISIONS_PER_REQUEST):
            batch = missing[start:start + MAX_REVISIONS_PER_REQUEST]
            sources = client.get_revision_wikitext([revision_id for _, _, revision_id in batch])
            for source_revision_id, page_id, revision_id in batch:
                source = sources.get(revision_id)
                if source is None or source["pageid"] != page_id:
                    continue
                self.store.save_revision_wikitext(source_revision_id, client.language, source)
