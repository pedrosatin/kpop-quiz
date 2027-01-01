"""Offline factual universe for daily crosswords (including ineligible lengths)."""
from __future__ import annotations

import hashlib
import itertools
import re
import sqlite3
from collections import defaultdict
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path

from .crossword_cli import normalize, validate_source
from .entities import PSEUDONYM_ALIAS_TYPE
from .quiz_repository import _has_open_conflict, _open_conflict_index
from .storage import canonical_json

PREDICATES = {'has_member', 'formed_on', 'record_label'}

def digest(value) -> str:
    return hashlib.sha256(canonical_json(value)).hexdigest()

def cited_year(source: dict) -> str | None:
    """Year of a formation source, only when its own snippet states that year."""
    match = re.fullmatch(r'(\d{4})(?:-\d{2}-\d{2})?', source['value'])
    if source['predicate'] != 'formed_on' or not match:
        return None
    return match[1] if re.search(rf'(?<!\d){match[1]}(?!\d)', source['snippet']) else None

def clue_text(sources: list[dict]) -> dict:
    """Describe documented relations without claiming a current affiliation."""
    atoms = {s['predicate']: s['value'] for s in sources}
    if len(sources) == 1 and set(atoms) == {'has_member'}:
        member = atoms['has_member']
        return {'pt-BR': f'Grupo com participação documentada de {member}.',
                'en': f'Group with documented membership of {member}.'}
    if len(sources) == 2 and set(atoms) == {'has_member', 'formed_on'}:
        year = cited_year(next(s for s in sources if s['predicate'] == 'formed_on'))
        if year is None:
            raise ValueError('formation year not stated by its source')
        member = atoms['has_member']
        return {'pt-BR': f'Grupo formado em {year} que já teve {member} entre os integrantes.',
                'en': f'Group formed in {year} that has had {member} as a member.'}
    if len(sources) == 2 and set(atoms) == {'formed_on', 'record_label'}:
        formed, label = atoms['formed_on'], atoms['record_label']
        return {'pt-BR': f'Grupo formado em {formed}. Gravadora documentada: {label}.',
                'en': f'Group formed in {formed}. Documented record label: {label}.'}
    raise ValueError('unsupported clue template')

@dataclass
class FactBase:
    groups: dict[str, dict]
    matches: dict[tuple[str, str], set[str]]
    sources: dict[str, list[dict]]

    @property
    def identity(self) -> str:
        return digest({'groups': self.groups,
                       'matches': [[*a, sorted(q)] for a, q in sorted(self.matches.items())],
                       'sources': self.sources})

    def matching(self, sources: list[dict]) -> list[str]:
        return sorted(set.intersection(*(self.matches.get((s['predicate'], s['value']), set())
                                        for s in sources))) if sources else []

    def era(self, qid: str) -> dict | None:
        """The formation source a member clue may cite, if one year is stated."""
        formed = [s for s in self.sources.get(qid, []) if s['predicate'] == 'formed_on']
        cited = [s for s in formed if cited_year(s)]
        return cited[0] if cited and len({s['value'][:4] for s in formed}) == 1 else None

    def clues(self, qid: str) -> list[list[dict]]:
        """Unique clues; a member clue also cites the formation year when the base has it.

        The member alone must already identify the group, so adding the year
        never changes which groups or how many clues each one has: the daily
        draw picks the same words and only the wording gains the era.
        """
        own = self.sources.get(qid, [])
        members = [[s] for s in own if s['predicate'] == 'has_member']
        pairs = [[a, b] for a, b in itertools.product(own, own)
                 if a['predicate'] == 'formed_on' and b['predicate'] == 'record_label']
        era = self.era(qid)
        return [[*ss, era] if era and ss[0]['predicate'] == 'has_member' else ss
                for ss in members + pairs if self.matching(ss) == [qid]]

    def eligible(self, excluded=()) -> dict[str, dict]:
        return {q: g for q, g in sorted(self.groups.items())
                if q not in excluded and 1 <= len(normalize(g['canonical_name'])) <= 9
                and self.clues(q)}

def load_base(database: Path) -> FactBase:
    """Read a consistent SQLite snapshot; no migrations or network calls."""
    with closing(sqlite3.connect(database.resolve().as_uri() + '?mode=ro', uri=True)) as c:
        c.execute('PRAGMA query_only=ON')
        c.execute('BEGIN')
        return read_base(c)

def read_base(c: sqlite3.Connection) -> FactBase:
    """Read the factual universe from an open connection, which it only queries.

    ``load_base`` wraps it in a read-only snapshot; the daily runner passes the
    connection it already holds open in ``mode=ro``.
    """
    factory = c.row_factory
    c.row_factory = sqlite3.Row
    try:
        return _read_base(c)
    finally:
        c.row_factory = factory

def _read_base(c: sqlite3.Connection) -> FactBase:
    groups = {}

    aliases_by_id = defaultdict(set)
    for entity_id, name in c.execute('''
        SELECT a.entity_id, a.name
        FROM entity_aliases a
        JOIN entities e ON e.id = a.entity_id
        WHERE e.entity_type='group' AND a.alias_type != ?
    ''', (PSEUDONYM_ALIAS_TYPE,)).fetchall():
        aliases_by_id[entity_id].add(name)

    for r in c.execute("SELECT * FROM entities WHERE entity_type='group' ORDER BY wikidata_id").fetchall():
        groups[r['wikidata_id']] = {
            'canonical_name': r['canonical_name'],
            'aliases': sorted(aliases_by_id[r['id']])
        }
    conflicts = _open_conflict_index(c.execute("SELECT * FROM facts WHERE status='conflict'").fetchall())
    facts_with_evidence = {
        row[0] for row in c.execute('SELECT DISTINCT fact_id FROM fact_evidence').fetchall()
    }
    evidence_by_fact = defaultdict(list)
    for ev in c.execute("""SELECT fe.fact_id,fe.locator,fe.snippet,
        sr.external_revision_id,sp.language,sp.external_page_id
        FROM fact_evidence fe JOIN source_revisions sr ON sr.id=fe.source_revision_id
        JOIN source_pages sp ON sp.id=sr.source_page_id
        WHERE fe.evidence_type='wikipedia_revision'
        ORDER BY fe.locator,fe.snippet,sr.external_revision_id,sp.external_page_id""").fetchall():
        evidence_by_fact[ev['fact_id']].append(ev)
    matches, sources = defaultdict(set), defaultdict(list)
    rows = c.execute("""SELECT f.*,e.wikidata_id,coalesce(f.value_time,v.canonical_name) value
        FROM facts f JOIN entities e ON e.id=f.subject_entity_id
        LEFT JOIN entities v ON v.id=f.value_entity_id ORDER BY f.statement_id""").fetchall()
    for r in rows:
        qid = r['wikidata_id']
        if (qid not in groups or r['predicate'] not in PREDICATES or r['status'] != 'accepted'
                or _has_open_conflict(r, conflicts) or not isinstance(r['value'], str)):
            continue
        if r['id'] not in facts_with_evidence:
            continue
        matches[r['predicate'], r['value']].add(qid)
        for ev in evidence_by_fact[r['id']]:
            source = {'url': f"https://{ev['language']}.wikipedia.org/w/index.php?curid={ev['external_page_id']}&oldid={ev['external_revision_id']}",
                      'locator': ev['locator'], 'snippet': ev['snippet'], 'statement_id': r['statement_id'],
                      'predicate': r['predicate'], 'value': r['value']}
            try:
                validate_source(source, qid)
            except ValueError:
                continue
            sources[qid].append(source)
    ordered = {q: sorted({canonical_json(s): s for s in ss}.values(), key=canonical_json)
               for q, ss in sorted(sources.items())}
    return FactBase(groups, dict(matches), ordered)
