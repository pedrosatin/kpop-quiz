"""Synthetic deterministic fixtures; no real database or network dependencies."""
import copy
import json
import random
import re
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from kpop_scraping.crossword_daily import (DAILY_MIN_ENTRIES, DEFAULT_LIMITS, generate,
                                         history_context, next_context, validate,
                                         validate_published)
from kpop_scraping.crossword_daily_cli import benchmark, protected_output
from kpop_scraping.crossword_daily_layout import (BudgetExhausted, canonical_board,
                                                count_assignments, geometry, place)
from kpop_scraping.crossword_daily_repository import FactBase, clue_text, digest, load_base, read_base
from kpop_scraping.crossword_cli import normalize, validate_source

ROOT = Path(__file__).resolve().parents[1]
DAY = '2026-10-21'
BOOT = dict(state='bootstrap', date=DAY, qids=[])


def fixture():
    groups, sources, matches = {}, {}, {}
    for i, name in enumerate([word + str(i % 10) for i, word in enumerate(
            ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT', 'GOLF', 'HOTEL',
             'INDIA', 'JULIET', 'KILO', 'LIMA', 'MANGO', 'NOVEMBER', 'OSCAR', 'PAPA',
             'QUEBEC', 'ROMEO', 'SIERRA', 'TANGO', 'UNIFORM', 'VICTOR', 'WHISKEY',
             'XRAY', 'YANKEE', 'ZULU'])], 1):
        qid = f'Q{i}'
        groups[qid] = dict(canonical_name=name, aliases=[name.lower()])
        source = dict(url=f'https://en.wikipedia.org/w/index.php?curid={i}&oldid={i}',
                      locator=f'wikipedia:en:pageid={i}:revid={i}#wikitext[0:10]',
                      snippet=f'Documented membership {i}', statement_id=f'{qid}$fixture',
                      predicate='has_member', value=f'Member {i}')
        sources[qid] = [source]
        matches['has_member', source['value']] = {qid}
    return FactBase(groups, matches, sources)


def with_formation(base, years):
    for qid, year in years.items():
        member = base.sources[qid][0]
        base.sources[qid].append(dict(
            member, statement_id=f'{qid}$formed', predicate='formed_on', value=year,
            locator=member['locator'].replace('[0:10]', '[20:24]'),
            snippet=f'{base.groups[qid]["canonical_name"]} is a group formed in {year[:4]}.'))
        base.matches.setdefault(('formed_on', year), set()).add(qid)
    return base


def rehash(p):
    p['dataset_version'] = digest({k: v for k, v in p.items() if k != 'dataset_version'})


class DailyCrosswordTests(unittest.TestCase):
    def setUp(self):
        self.base = fixture()
        self.p = generate(self.base, DAY, 'fixture', BOOT)
        self.assertEqual(self.p['status'], 'ready')

    def test_deterministic_bytes_and_seed_date_variation(self):
        first = json.dumps(self.p, sort_keys=True).encode()
        self.assertEqual(first, json.dumps(generate(self.base, DAY, 'fixture', BOOT), sort_keys=True).encode())
        other = generate(self.base, DAY, 'different', BOOT)
        self.assertNotEqual(self.p['puzzle'], other['puzzle'])
        context = dict(state='bootstrap', date='2026-10-22', qids=[])
        self.assertNotEqual(self.p['dataset_version'], generate(self.base, '2026-10-22', 'fixture', context)['dataset_version'])
        reordered = copy.deepcopy(self.base)
        reordered.groups = dict(reversed(list(reordered.groups.items())))
        self.assertEqual(self.p, generate(reordered, DAY, 'fixture', BOOT))

    def test_previous_day_exclusion_and_order_canonicalization(self):
        context = next_context(self.p, self.base)
        p = generate(self.base, '2026-10-22', 'fixture', context)
        self.assertEqual(p['status'], 'ready')
        self.assertFalse(set(context['qids']) & set(p['puzzle']['vocabulary']))
        context['qids'].reverse()
        self.assertEqual(p, generate(self.base, '2026-10-22', 'fixture', context))
        changed = dict(state='omitted', date=DAY, qids=[])
        self.assertNotEqual(p['dataset_version'], generate(self.base, '2026-10-22', 'fixture', changed)['dataset_version'])

    def test_explicit_bootstrap_omission_and_missing_history(self):
        for context in [None, {}, dict(state='missing', date='2026-10-20', qids=[]),
                        dict(state='played', date='2026-10-20', qids=[]),
                        dict(state='omitted', date='2026-10-20', qids=['Q1'])]:
            with self.subTest(context=context), self.assertRaises(ValueError):
                generate(self.base, DAY, 'fixture', context)
        context = dict(state='omitted', date='2026-10-20', qids=[])
        self.assertEqual(history_context(DAY, context), context)
        for day in ['2026-10-19', '2026-10-21', '2026-02-31', '2026-1-1']:
            with self.subTest(day=day), self.assertRaises(ValueError):
                generate(self.base, DAY, 'fixture', dict(context, date=day))
        with self.assertRaises(ValueError):
            generate(self.base, DAY, 'fixture', dict(BOOT, date='2026-10-20'))

    def test_all_universe_matching_precedes_length_filter(self):
        qid = self.p['puzzle']['entries'][0]['qid']
        self.base.groups['Q999'] = dict(canonical_name='Too long to fit in nine cells', aliases=[])
        atom = ('has_member', self.base.sources[qid][0]['value'])
        self.base.matches[atom].add('Q999')
        self.assertNotIn(qid, self.base.eligible())
        p = generate(self.base, DAY, 'fixture', BOOT)
        self.assertNotIn(qid, p['puzzle']['vocabulary'])
        # A forged singleton cannot override the recomputed index.
        old = copy.deepcopy(self.p)
        old['base_id'] = self.base.identity
        old['eligible_group_count'] = len(self.base.eligible())
        old['connected_group_count'] = len(self.base.eligible())
        old['puzzle']['audited_group_count'] = len(self.base.groups)
        rehash(old)
        with self.assertRaises(ValueError):
            validate(old, self.base)

    def test_alias_policy_is_within_game_and_digits_preserved(self):
        self.assertEqual(normalize('Áb-01!'), 'AB01')
        self.base.groups['Q999'] = dict(canonical_name='This canonical name is too long', aliases=[self.base.groups['Q1']['canonical_name']])
        self.assertIn('Q1', self.base.eligible())
        for g in self.base.groups.values():
            g['aliases'] = ['shared']
        p = generate(self.base, DAY, 'fixture', BOOT, dict(DEFAULT_LIMITS, attempts=3))
        self.assertEqual(p['status'], 'omitted')
        self.assertEqual(p['attempts'], 3)
        self.assertIsNone(p['puzzle'])
        self.assertEqual(sum(p['rejections'].values()), 3)
        self.assertEqual(next_context(p, self.base), dict(state='omitted', date=DAY, qids=[]))

    def test_formation_label_pair_uses_documented_relations(self):
        p = copy.deepcopy(self.p)
        e = p['puzzle']['entries'][0]
        qid = e['qid']
        original = self.base.sources[qid][0]
        sources = [dict(original, predicate='formed_on', value='2012-03-21', statement_id=qid + '$formed'),
                   dict(original, predicate='record_label', value='Historical Label', statement_id=qid + '$label')]
        self.base.sources[qid] = sources
        other = next(q for q in self.base.groups if q != qid)
        self.base.matches['formed_on', '2012-03-21'] = {qid, other}
        self.base.matches['record_label', 'Historical Label'] = {qid}
        self.assertEqual(self.base.clues(qid), [sources])
        e.update(sources=sources, clue=clue_text(sources))
        self.assertIn('2012-03-21', e['clue']['en'])
        self.assertIn('Documented record label', e['clue']['en'])
        p['base_id'] = self.base.identity
        rehash(p)
        validate(p, self.base)
        with self.assertRaises(ValueError):
            clue_text(sources[:1])

    def test_generated_member_clues_cite_formation_year_when_sourced(self):
        years = {q: str(2000 + int(q[1:])) for q in self.base.groups if int(q[1:]) % 2 == 0}
        years['Q2'] = '2012-03-21'
        base = with_formation(fixture(), years)
        p = generate(base, DAY, 'fixture', BOOT)
        validate(p, base)
        plain = copy.deepcopy(base)
        plain.era = lambda qid: None
        def layout(a):
            return [(e['qid'], e['row'], e['col'], e['direction']) for e in a['puzzle']['entries']]
        self.assertEqual(layout(p), layout(generate(plain, DAY, 'fixture', BOOT)))
        cited = uncited = 0
        for e in p['puzzle']['entries']:
            member = base.sources[e['qid']][0]
            if e['qid'] in years:
                cited += 1
                year = years[e['qid']][:4]
                formed = base.sources[e['qid']][1]
                self.assertEqual(e['sources'], [member, formed])
                self.assertEqual(e['clue'], {
                    'pt-BR': f"Grupo formado em {year} que já teve {member['value']} entre os integrantes.",
                    'en': f"Group formed in {year} that has had {member['value']} as a member."})
                for s in e['sources']:
                    validate_source(s, e['qid'])
                    self.assertRegex(s['url'], r'oldid=\d+$')
                    self.assertIn('#', s['locator'])
                self.assertIn(year, formed['snippet'])
            else:
                uncited += 1
                self.assertEqual(e['sources'], [member])
                self.assertEqual(e['clue'], {'pt-BR': f"Grupo com participação documentada de {member['value']}.",
                                             'en': f"Group with documented membership of {member['value']}."})
            for lang in ('pt-BR', 'en'):
                self.assertNotRegex(e['clue'][lang], r'anos|the \d{4}s')
                for year in re.findall(r'\d{4}', e['clue'][lang]):
                    self.assertTrue(any(year in s['snippet'] and s['value'].startswith(year)
                                        for s in e['sources'] if s['predicate'] == 'formed_on'))
        self.assertTrue(cited and uncited, (cited, uncited))

    def test_formation_year_never_invented(self):
        base = with_formation(fixture(), {'Q1': '2012', 'Q2': '2013', 'Q3': '2014', 'Q4': '2016'})
        base.sources['Q1'][1]['snippet'] = 'Q1 is a group formed by an agency.'
        base.sources['Q2'][1]['value'] = '201'
        base = with_formation(base, {'Q3': '2015', 'Q4': '2018'})
        base.sources['Q4'][2]['snippet'] = 'Q4 is a group formed by an agency.'
        for qid in ('Q1', 'Q2', 'Q3', 'Q4'):
            with self.subTest(qid=qid):
                self.assertIsNone(base.era(qid))
                self.assertEqual(base.clues(qid), [base.sources[qid][:1]])
        with self.assertRaisesRegex(ValueError, 'formation year'):
            clue_text(base.sources['Q1'][:2])
        base = with_formation(fixture(), {q: '2012' for q in self.base.groups})
        p = generate(base, DAY, 'fixture', BOOT)
        entry = p['puzzle']['entries'][0]
        self.assertIn('2012', entry['clue']['pt-BR'])
        for forged in [lambda e: e['clue'].update({'pt-BR': e['clue']['pt-BR'].replace('2012', '2013')}),
                       lambda e: e['sources'][1].update(snippet='Formed by an agency.')]:
            q = copy.deepcopy(p)
            forged(q['puzzle']['entries'][0])
            rehash(q)
            with self.subTest(forged=forged), self.assertRaises(ValueError):
                validate(q, base)

    def test_revision_locator_and_source_identity(self):
        s = copy.deepcopy(self.base.sources['Q1'][0])
        validate_source(s, 'Q1')
        for change in [dict(locator=s['locator'].replace('revid=1', 'revid=2')),
                       dict(locator=s['locator'].replace('[0:10]', '[10:10]')),
                       dict(statement_id='Q2$wrong'), dict(snippet='')]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                validate_source(dict(s, **change), 'Q1')
        for field in ['snippet', 'locator', 'value', 'statement_id']:
            b = copy.deepcopy(self.base)
            b.sources['Q1'][0][field] += 'changed'
            self.assertNotEqual(b.identity, self.base.identity)
        p = copy.deepcopy(self.p)
        p['puzzle']['entries'][0]['sources'][0]['snippet'] = 'Invented evidence'
        rehash(p)
        with self.assertRaisesRegex(ValueError, 'unverified source'):
            validate(p, self.base)

    def test_validation_recomputes_proof_and_counts(self):
        mutations = [lambda p: p['puzzle']['proof'].update(complete=False),
                     lambda p: p['puzzle']['proof'].update(nodes=99),
                     lambda p: p['puzzle']['proof'].update(solutions=True),
                     lambda p: p.update(eligible_group_count=999),
                     lambda p: p.update(attempts=True),
                     lambda p: p['puzzle'].update(rows=10),
                     lambda p: p['puzzle']['entries'][0].update(number=99),
                     lambda p: p['puzzle']['entries'][0]['matching_qids'].append('Q999'),
                     lambda p: p['puzzle']['cells'].append(dict(row=8, col=8, answer='X'))]
        for mutate in mutations:
            p = copy.deepcopy(self.p)
            mutate(p)
            rehash(p)
            with self.subTest(mutate=mutate), self.assertRaises(ValueError):
                validate(p, self.base)

    def test_budget_without_proof_omits_and_never_publishes_ready(self):
        p = generate(self.base, DAY, 'fixture', BOOT, dict(DEFAULT_LIMITS, attempts=200, proof_nodes=1))
        self.assertEqual(p['status'], 'omitted')
        self.assertGreater(p['rejections'].get('budget', 0), 0)
        self.assertEqual(sum(p['rejections'].values()), 200)
        p = copy.deepcopy(self.p)
        p['limits']['proof_nodes'] = 1
        rehash(p)
        with self.assertRaises(BudgetExhausted):
            validate(p, self.base)
        p = generate(self.base, DAY, 'fixture', BOOT, dict(DEFAULT_LIMITS, attempts=2, placement_nodes=1))
        self.assertEqual(p['status'], 'omitted')

    def test_ready_board_has_at_least_four_words(self):
        self.assertGreaterEqual(len(self.p['puzzle']['entries']), DAILY_MIN_ENTRIES)
        thin = copy.deepcopy(self.p)
        thin['puzzle']['entries'] = thin['puzzle']['entries'][:3]
        thin['puzzle']['vocabulary'] = sorted(e['qid'] for e in thin['puzzle']['entries'])
        thin['puzzle'] = canonical_board(thin['puzzle']['entries'])
        thin['puzzle']['audited_group_count'] = self.p['puzzle']['audited_group_count']
        thin['puzzle']['proof'] = dict(solutions=1, complete=True, nodes=1)
        rehash(thin)
        with self.assertRaisesRegex(ValueError, 'entry count'):
            validate_published(thin)

    def test_three_eligible_groups_omit_the_day(self):
        keep = {f'Q{i}' for i in range(1, 4)}
        small = FactBase(
            {qid: self.base.groups[qid] for qid in keep},
            {atom: {qid for qid in qids if qid in keep}
             for atom, qids in self.base.matches.items()
             if any(qid in keep for qid in qids)},
            {qid: self.base.sources[qid] for qid in keep},
        )
        p = generate(small, DAY, 'fixture', BOOT, dict(DEFAULT_LIMITS, attempts=5))
        self.assertEqual(p['status'], 'omitted')
        self.assertIsNone(p['puzzle'])
        self.assertEqual(p['attempts'], 5)
        self.assertEqual(sum(p['rejections'].values()), 5)

    def test_history_still_accepts_three_word_previous_days(self):
        context = dict(state='played', date='2026-10-20', qids=['Q1', 'Q2', 'Q3'])
        self.assertEqual(history_context(DAY, context), context)

    def test_schema_and_python_contract(self):
        schema = json.loads((ROOT / 'schemas/crossword-daily-v1.json').read_text())
        self.assertEqual(set(schema['required']), set(self.p))
        try:
            import fastjsonschema
        except ImportError:
            return
        check = fastjsonschema.compile(schema)
        check(self.p)
        p = generate(self.base, DAY, 'fixture', BOOT, dict(DEFAULT_LIMITS, attempts=1, proof_nodes=1))
        check(p)

    def test_benchmark_sequential_sample_and_output_protection(self):
        with tempfile.TemporaryDirectory() as d:
            out = Path(d) / '.scratch' / 'run'
            report = benchmark(self.base, DAY, 3, 'fixture', BOOT, DEFAULT_LIMITS, out)
            self.assertEqual(report['days'], 3)
            self.assertTrue(report['consecutive_intersections_empty'])
            self.assertEqual(len(list(out.glob('2026-*.json'))), 3)
            source = Path(d) / 'source'
            source.write_text('protected')
            alias = Path(d) / 'alias'
            alias.symlink_to(source)
            hardlink = Path(d) / 'hardlink'
            hardlink.hardlink_to(source)
            for dest in [source, alias, hardlink]:
                with self.assertRaises(ValueError):
                    protected_output(dest, [source])


class GeometryAndSolverTests(unittest.TestCase):
    def test_undeclared_runs_parallel_overlap_and_disconnection(self):
        a = dict(qid='Q1', answer='ABC', row=0, col=0, direction='across')
        b = dict(qid='Q2', answer='DEF', row=1, col=0, direction='across')
        for entry in [b, dict(b, row=0, answer='ABC'), dict(b, row=4)]:
            with self.subTest(entry=entry), self.assertRaises(ValueError):
                geometry([a, entry])
        with self.assertRaises(ValueError):
            geometry([dict(a, answer='ABCDEFGHIJ')])
        with self.assertRaises(ValueError):
            geometry([a, dict(b, col=3, row=0)])

    def test_multiple_assignments_counterexample_and_budget(self):
        entries = [dict(answer='AB', row=0, col=0, direction='across'),
                   dict(answer='AC', row=0, col=0, direction='down')]
        domains = [[('Q1', 'AB'), ('Q2', 'AD')], [('Q3', 'AC')]]
        self.assertEqual(count_assignments(entries, domains)['solutions'], 2)
        self.assertEqual(count_assignments(entries, [[('Q1', 'AB')], [('Q3', 'BC')]])['solutions'], 0)
        with self.assertRaises(BudgetExhausted):
            count_assignments(entries, domains, node_limit=1)
        self.assertEqual(count_assignments(entries, [[('Q1', 'AB')], [('Q3', 'AC')]])['solutions'], 1)
        # Alternate letters are considered despite the stored solution's letters.
        self.assertEqual(count_assignments(entries, [[('Q1', 'XY')], [('Q3', 'XZ')]])['solutions'], 1)

    def test_place_deterministic_characterization(self):
        groups = fixture().groups
        self.assertEqual(
            place(groups, random.Random(1), 4, 5000),
            [
                {'qid': 'Q13', 'answer': 'MANGO2', 'row': 0, 'col': 0, 'direction': 'across'},
                {'qid': 'Q6', 'answer': 'FOXTROT5', 'row': -1, 'col': 4, 'direction': 'down'},
                {'qid': 'Q26', 'answer': 'ZULU5', 'row': 6, 'col': 0, 'direction': 'across'},
                {'qid': 'Q8', 'answer': 'HOTEL7', 'row': 2, 'col': 2, 'direction': 'down'},
            ],
        )
        entries_seed7 = place(groups, random.Random(7), 4, 5000)
        self.assertEqual(
            entries_seed7,
            [
                {'qid': 'Q19', 'answer': 'SIERRA8', 'row': 0, 'col': 0, 'direction': 'down'},
                {'qid': 'Q23', 'answer': 'WHISKEY2', 'row': 0, 'col': -3, 'direction': 'across'},
                {'qid': 'Q6', 'answer': 'FOXTROT5', 'row': 4, 'col': -4, 'direction': 'across'},
                {'qid': 'Q10', 'answer': 'JULIET9', 'row': 2, 'col': -4, 'direction': 'across'},
            ],
        )
        board = canonical_board(entries_seed7)
        self.assertEqual((board['rows'], board['cols']), (7, 9))
        self.assertEqual([e['number'] for e in board['entries']], [1, 2, 3, 4])
        with self.assertRaises(BudgetExhausted):
            place(groups, random.Random(1), 4, 1)
        shared_alias = {k: dict(v, aliases=['shared']) for k, v in groups.items()}
        with self.assertRaises(ValueError):
            place(shared_alias, random.Random(1), 4, 5000)


class RepositoryTests(unittest.TestCase):
    def test_readonly_loading_conflicts_ambiguity_and_cli(self):
        fixture_base = fixture()
        with tempfile.TemporaryDirectory() as d:
            database = Path(d) / 'facts.db'
            c = sqlite3.connect(database)
            c.executescript('''
                CREATE TABLE entities(id INTEGER, wikidata_id TEXT, canonical_name TEXT, entity_type TEXT);
                CREATE TABLE entity_aliases(entity_id INTEGER, name TEXT, alias_type TEXT);
                CREATE TABLE facts(id INTEGER, subject_entity_id INTEGER, value_entity_id INTEGER, predicate TEXT, status TEXT, value_time TEXT, statement_id TEXT);
                CREATE TABLE source_revisions(id INTEGER, external_revision_id INTEGER, source_page_id INTEGER);
                CREATE TABLE source_pages(id INTEGER, language TEXT, external_page_id INTEGER);
                CREATE TABLE fact_evidence(fact_id INTEGER, source_revision_id INTEGER, evidence_type TEXT, locator TEXT, snippet TEXT);
            ''')
            for i, (qid, g) in enumerate(fixture_base.groups.items(), 1):
                s = fixture_base.sources[qid][0]
                c.execute('INSERT INTO entities VALUES(?,?,?,?)', (i, qid, g['canonical_name'], 'group'))
                c.execute('INSERT INTO entities VALUES(?,?,?,?)', (100 + i, f'Q{100+i}', s['value'], 'person'))
                c.execute("INSERT INTO entity_aliases VALUES(?,?,'alias')", (i, g['aliases'][0]))
                c.execute("INSERT INTO entity_aliases VALUES(?,'P742 only','pseudonym')", (i,))
                c.execute('INSERT INTO facts VALUES(?,?,?,?,?,?,?)', (i, i, 100 + i, 'has_member', 'accepted', None, s['statement_id']))
                c.execute('INSERT INTO source_pages VALUES(?,?,?)', (i, 'en', i))
                c.execute('INSERT INTO source_revisions VALUES(?,?,?)', (i, i, i))
                c.execute('INSERT INTO fact_evidence VALUES(?,?,?,?,?)', (i, i, 'wikipedia_revision', s['locator'], s['snippet']))
            # A long group with accepted evidence participates even without publishable revision evidence.
            c.execute("INSERT INTO entities VALUES(999,'Q999','Far too long for the crossword','group')")
            c.execute("INSERT INTO facts VALUES(999,999,101,'has_member','accepted',NULL,'Q999$fixture')")
            c.execute("INSERT INTO fact_evidence VALUES(999,1,'wikidata_reference','reference','evidence')")
            c.commit()
            c.close()
            before = database.read_bytes()
            base = load_base(database)
            self.assertEqual(len(base.groups), len(fixture_base.groups) + 1)
            self.assertEqual({qid: g['aliases'] for qid, g in base.groups.items() if qid != 'Q999'}, {qid: g['aliases'][:1] for qid, g in fixture_base.groups.items()})
            self.assertEqual(base.matching(fixture_base.sources['Q1']), ['Q1', 'Q999'])
            self.assertNotIn('Q1', base.eligible())
            self.assertEqual(database.read_bytes(), before)
            output = Path(d) / 'daily.json'
            args = [sys.executable, '-m', 'kpop_scraping.crossword_daily_cli', '--database', str(database),
                    '--reference-date', DAY, '--bootstrap', '--output', str(output)]
            run = subprocess.run(args, check=False, cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(run.returncode, 0, run.stdout + run.stderr)
            artifact = output.read_bytes()
            self.assertEqual(subprocess.run(args, check=False, cwd=ROOT, capture_output=True).returncode, 0)
            self.assertEqual(artifact, output.read_bytes())
            missing = subprocess.run([a for a in args if a != '--bootstrap'], check=False, cwd=ROOT, capture_output=True)
            self.assertEqual(missing.returncode, 1)
            self.assertEqual(artifact, output.read_bytes())
            overwrite = list(args)
            overwrite[-1] = str(database)
            self.assertEqual(subprocess.run(overwrite, check=False, cwd=ROOT, capture_output=True).returncode, 1)
            self.assertEqual(database.read_bytes(), before)
            verify = subprocess.run([*args[:5], '--verify', str(output)], check=False, cwd=ROOT, capture_output=True, text=True)
            self.assertEqual(verify.returncode, 0, verify.stdout + verify.stderr)
            self.assertEqual(database.read_bytes(), before)
            c = sqlite3.connect(database)
            c.execute("INSERT INTO facts VALUES(1000,2,102,'has_member','conflict',NULL,'Q2$conflict')")
            c.commit()
            c.close()
            self.assertNotIn('Q2', load_base(database).eligible())

    def test_read_base_uses_constant_queries(self):
        fixture_base = fixture()
        with tempfile.TemporaryDirectory() as d:
            database = Path(d) / 'test.sqlite'
            c = sqlite3.connect(database)
            c.executescript('''
                CREATE TABLE entities(id INT, wikidata_id TEXT, canonical_name TEXT, entity_type TEXT);
                CREATE TABLE entity_aliases(entity_id INT, name TEXT, alias_type TEXT);
                CREATE TABLE facts(id INT, subject_entity_id INT, value_entity_id INT, predicate TEXT, status TEXT, value_time TEXT, statement_id TEXT);
                CREATE TABLE source_pages(id INT, language TEXT, external_page_id TEXT);
                CREATE TABLE source_revisions(id INT, source_page_id INT, external_revision_id TEXT);
                CREATE TABLE fact_evidence(fact_id INT, source_revision_id INT, evidence_type TEXT, locator TEXT, snippet TEXT);
            ''')
            for i, (qid, group) in enumerate(fixture_base.groups.items(), 1):
                s = fixture_base.sources[qid][0]
                c.execute('INSERT INTO entities VALUES(?,?,?,?)', (i, qid, group['canonical_name'], 'group'))
                c.execute('INSERT INTO entities VALUES(?,?,?,?)', (100 + i, f'QM{i}', s['value'], 'person'))
                c.execute('INSERT INTO facts VALUES(?,?,?,?,?,?,?)', (i, i, 100 + i, 'has_member', 'accepted', None, s['statement_id']))
                c.execute('INSERT INTO source_pages VALUES(?,?,?)', (i, 'en', str(i)))
                c.execute('INSERT INTO source_revisions VALUES(?,?,?)', (i, i, str(i)))
                c.execute('INSERT INTO fact_evidence VALUES(?,?,?,?,?)', (i, i, 'wikipedia_revision', s['locator'], s['snippet']))
            c.commit()
            c.close()

            queries = []
            ro = sqlite3.connect(database.resolve().as_uri() + '?mode=ro', uri=True)
            ro.execute('PRAGMA query_only=ON')
            ro.set_trace_callback(queries.append)
            try:
                base = read_base(ro)
            finally:
                ro.close()
            self.assertEqual(len(base.groups), len(fixture_base.groups))
            self.assertEqual(len(base.sources), len(fixture_base.sources))
            self.assertLessEqual(len(queries), 6)


if __name__ == '__main__':
    unittest.main()
