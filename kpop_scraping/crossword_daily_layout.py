"""Bounded connected placement and assignment enumeration for fixed clue slots."""
from __future__ import annotations

from .crossword_cli import normalize

class BudgetExhausted(ValueError):
    pass

def positions(entry):
    dr, dc = (0, 1) if entry['direction'] == 'across' else (1, 0)
    return [(entry['row'] + i * dr, entry['col'] + i * dc)
            for i in range(len(entry['answer']))]

def geometry(entries: list[dict], *, complete=True) -> dict:
    cells, owners = {}, {}
    declared = set()
    for i, e in enumerate(entries):
        coords = positions(e)
        if not coords or e['direction'] not in ('across', 'down'):
            raise ValueError('invalid slot')
        slot = (e['row'], e['col'], e['direction'], len(coords))
        if slot in declared:
            raise ValueError('duplicate slot')
        declared.add(slot)
        for coord, ch in zip(coords, e['answer'], strict=True):
            if coord in cells and (cells[coord] != ch or any(
                    entries[j]['direction'] == e['direction'] for j in owners[coord])):
                raise ValueError('invalid crossing')
            cells[coord] = ch
            owners.setdefault(coord, []).append(i)
    rs, cs = [r for r, _ in cells], [c for _, c in cells]
    if max(rs) - min(rs) >= 9 or max(cs) - min(cs) >= 9:
        raise ValueError('board bounds')
    for r, c in cells:
        for direction, dr, dc in [('across', 0, 1), ('down', 1, 0)]:
            if (r - dr, c - dc) in cells:
                continue
            length = 1
            while (r + length * dr, c + length * dc) in cells:
                length += 1
            if length > 1 and (r, c, direction, length) not in declared:
                raise ValueError('undeclared run or adjacency')
    reached = {0}
    for _ in entries:
        for ids in owners.values():
            if reached.intersection(ids):
                reached.update(ids)
    if complete and len(reached) != len(entries):
        raise ValueError('disconnected slots')
    return cells

def canonical_board(entries):
    cells = geometry(entries)
    top, left = min(r for r, _ in cells), min(c for _, c in cells)
    result = [dict(e, row=e['row'] - top, col=e['col'] - left) for e in entries]
    result.sort(key=lambda e: (e['row'], e['col'], e['direction']))
    starts = sorted({(e['row'], e['col']) for e in result})
    for e in result:
        e['number'] = starts.index((e['row'], e['col'])) + 1
    cells = geometry(result)
    return {'rows': max(r for r, _ in cells) + 1, 'cols': max(c for _, c in cells) + 1,
            'entries': result, 'vocabulary': sorted(e['qid'] for e in result),
            'cells': [{'row': r, 'col': c, 'answer': ch} for (r, c), ch in sorted(cells.items())]}

def count_assignments(entries, domains, node_limit=10000):
    """Count up to two assignments, never label an interrupted proof complete.

    Each domain contains (QID, canonical normalized answer) pairs for that clue.
    Stored solution letters constrain only lengths; crossings constrain letters.
    """
    if type(node_limit) is not int or node_limit < 1:
        raise ValueError('invalid proof budget')
    coords = [positions(e) for e in entries]
    if len(domains) != len(entries):
        raise ValueError('domain count')
    options = [sorted(set((q, w) for q, w in domain if len(w) == len(coords[i])))
               for i, domain in enumerate(domains)]
    if len(options) != len(entries):
        raise ValueError('domain count')
    order = sorted(range(len(entries)), key=lambda i: (len(options[i]), i))
    solutions, nodes = 0, 0

    def visit(depth, filled, used):
        nonlocal solutions, nodes
        nodes += 1
        if nodes > node_limit:
            raise BudgetExhausted('assignment proof budget exhausted')
        if depth == len(order):
            solutions += 1
            return
        i = order[depth]
        for qid, word in options[i]:
            if qid in used or any(p in filled and filled[p] != ch for p, ch in zip(coords[i], word, strict=True)):
                continue
            visit(depth + 1, {**filled, **dict(zip(coords[i], word, strict=True))}, used | {qid})
            if solutions == 2:
                return
    visit(0, {}, set())
    return {'solutions': solutions, 'complete': True, 'nodes': nodes}

def connected_count(groups):
    unseen = set(groups)
    largest = 0
    letters = {q: set(normalize(g['canonical_name'])) for q, g in groups.items()}
    while unseen:
        reached, pending = set(), [min(unseen)]
        while pending:
            q = pending.pop()
            if q in reached:
                continue
            reached.add(q)
            pending.extend(r for r in sorted(unseen - reached) if letters[q] & letters[r])
        unseen -= reached
        largest = max(largest, len(reached))
    return largest

def _group_names(group):
    return {normalize(n) for n in [group['canonical_name'], *group['aliases']]} - {''}


def _entry_crossings(entry, answer):
    direction = 'down' if entry['direction'] == 'across' else 'across'
    dr, dc = (1, 0) if direction == 'down' else (0, 1)
    return {
        (r - i * dr, c - i * dc, direction)
        for (r, c), ch in zip(positions(entry), entry['answer'], strict=True)
        for i, other in enumerate(answer)
        if ch == other
    }


def _crossing_proposals(entries, answer):
    proposals = set()
    for entry in entries:
        proposals.update(_entry_crossings(entry, answer))
    return sorted(proposals)


class _PlacementAttempt:
    def __init__(self, groups, rng, node_limit):
        self.groups = groups
        self.rng = rng
        self.node_limit = node_limit
        self.nodes = 0
        self.qids = sorted(groups)
        rng.shuffle(self.qids)
        first = self.qids.pop()
        self.entries = [dict(
            qid=first,
            answer=normalize(groups[first]['canonical_name']),
            row=0,
            col=0,
            direction=rng.choice(['across', 'down']),
        )]

    def run(self, target):
        while len(self.entries) < target:
            if not self._add_next():
                raise ValueError('no compatible placement')
        return self.entries

    def _add_next(self):
        placed = {e['qid'] for e in self.entries}
        candidates = [q for q in self.qids if q not in placed]
        self.rng.shuffle(candidates)
        used_names = set().union(*(_group_names(self.groups[q]) for q in placed))
        for qid in candidates:
            if _group_names(self.groups[qid]) & used_names:
                continue
            if self._try_place_qid(qid):
                return True
        return False

    def _try_place_qid(self, qid):
        answer = normalize(self.groups[qid]['canonical_name'])
        proposals = _crossing_proposals(self.entries, answer)
        self.rng.shuffle(proposals)
        for row, col, direction in proposals:
            self.nodes += 1
            if self.nodes > self.node_limit:
                raise BudgetExhausted('placement budget exhausted')
            proposed = dict(qid=qid, answer=answer, row=row, col=col, direction=direction)
            if self._fits(proposed):
                self.entries.append(proposed)
                return True
        return False

    def _fits(self, proposed):
        try:
            geometry([*self.entries, proposed])
        except ValueError:
            return False
        return True


def place(groups, rng, target, node_limit):
    """One greedy randomized attempt; every added slot crosses the existing board."""
    return _PlacementAttempt(groups, rng, node_limit).run(target)
