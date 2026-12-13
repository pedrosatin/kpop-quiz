"""Deterministic generation of 3x3 intersection grids from sourced facts."""

from __future__ import annotations

import functools
import hashlib
import itertools
import random
import re
import sqlite3
from collections import defaultdict
from datetime import date, timedelta
from math import comb
from typing import Any
from collections.abc import Callable, Iterable

from .daily_relevance import high_relevance_ids, load_daily_relevance_scores, log_relevance_fallback
from .grid_membership import grid_member_facts
from .grid_schema import GRID_SCHEMA_VERSION, validate_intersection_grid
from .lazy_order import combination_at, shuffled_blocks, shuffled_combinations
from .puzzle_schema import serialize_evidence
from .display_names import group_display_labels, locale_source_name, strip_zero_width
from .quiz_models import DEFAULT_REFERENCE_DATE, Entity, Evidence, Fact
from .quiz_repository import (
    _dataset_version,
    _groups_with_complete_members as _groups_with_complete_members,
    _load_entities,
    _load_facts,
)
from .quiz_utils import hash_payload, reference_date_today

QID_REGEX = re.compile(r"^Q[1-9][0-9]*$")

DECADE_CRITERIA: dict[str, dict[str, Any]] = {
    "formed_1990s": {
        "id": "formed_1990s",
        "category": "formed_on",
        "label": {
            "pt-BR": "Formado nos anos 1990",
            "en": "Formed in the 1990s",
        },
        "year_min": 1990,
        "year_max": 1999,
    },
    "formed_2000s": {
        "id": "formed_2000s",
        "category": "formed_on",
        "label": {
            "pt-BR": "Formado nos anos 2000",
            "en": "Formed in the 2000s",
        },
        "year_min": 2000,
        "year_max": 2009,
    },
    "formed_2010s": {
        "id": "formed_2010s",
        "category": "formed_on",
        "label": {
            "pt-BR": "Formado nos anos 2010",
            "en": "Formed in the 2010s",
        },
        "year_min": 2010,
        "year_max": 2019,
    },
    "formed_2020s": {
        "id": "formed_2020s",
        "category": "formed_on",
        "label": {
            "pt-BR": "Formado nos anos 2020",
            "en": "Formed in the 2020s",
        },
        "year_min": 2020,
        "year_max": 2029,
    },
}

KNOWN_RECORD_LABELS: dict[str, tuple[str, dict[str, str]]] = {
    "Q483238": ("label_jyp", {"pt-BR": "JYP Entertainment", "en": "JYP Entertainment"}),
    "Q483938": ("label_sm", {"pt-BR": "SM Entertainment", "en": "SM Entertainment"}),
    "Q50595": ("label_yg", {"pt-BR": "YG Entertainment", "en": "YG Entertainment"}),
    "Q16161254": ("label_hybe", {"pt-BR": "HYBE", "en": "HYBE"}),
    "Q106296918": ("label_bighit", {"pt-BR": "Big Hit Music", "en": "Big Hit Music"}),
    "Q484449": ("label_cube", {"pt-BR": "Cube Entertainment", "en": "Cube Entertainment"}),
    "Q255363": ("label_starship", {"pt-BR": "Starship Entertainment", "en": "Starship Entertainment"}),
    "Q12581039": ("label_fnc", {"pt-BR": "FNC Entertainment", "en": "FNC Entertainment"}),
    "Q45282": ("label_pledis", {"pt-BR": "Pledis Entertainment", "en": "Pledis Entertainment"}),
    "Q50596": ("label_woollim", {"pt-BR": "Woollim Entertainment", "en": "Woollim Entertainment"}),
    "Q489428": ("label_dsp", {"pt-BR": "DSP Media", "en": "DSP Media"}),
    "Q31179359": ("label_kq", {"pt-BR": "KQ Entertainment", "en": "KQ Entertainment"}),
    "Q13424955": ("label_fantagio", {"pt-BR": "Fantagio", "en": "Fantagio"}),
    "Q483957": ("label_sm", {"pt-BR": "SM Entertainment", "en": "SM Entertainment"}),
    "Q483471": ("label_yg", {"pt-BR": "YG Entertainment", "en": "YG Entertainment"}),
    "Q106399432": ("label_hybe", {"pt-BR": "HYBE", "en": "HYBE"}),
    "Q523826": ("label_bighit", {"pt-BR": "Big Hit Music", "en": "Big Hit Music"}),
    "Q483327": ("label_cube", {"pt-BR": "Cube Entertainment", "en": "Cube Entertainment"}),
    "Q491823": ("label_starship", {"pt-BR": "Starship Entertainment", "en": "Starship Entertainment"}),
    "Q484795": ("label_fnc", {"pt-BR": "FNC Entertainment", "en": "FNC Entertainment"}),
    "Q492067": ("label_pledis", {"pt-BR": "Pledis Entertainment", "en": "Pledis Entertainment"}),
    "Q486717": ("label_woollim", {"pt-BR": "Woollim Entertainment", "en": "Woollim Entertainment"}),
    "Q487053": ("label_dsp", {"pt-BR": "DSP Media", "en": "DSP Media"}),
}

MEMBER_COUNT_CRITERIA: dict[str, dict[str, Any]] = {
    "members_3": {
        "id": "members_3",
        "category": "has_member",
        "label": {"pt-BR": "3 integrantes", "en": "3 members"},
        "predicate": lambda count: count == 3,
    },
    "members_4": {
        "id": "members_4",
        "category": "has_member",
        "label": {"pt-BR": "4 integrantes", "en": "4 members"},
        "predicate": lambda count: count == 4,
    },
    "members_5": {
        "id": "members_5",
        "category": "has_member",
        "label": {"pt-BR": "5 integrantes", "en": "5 members"},
        "predicate": lambda count: count == 5,
    },
    "members_6": {
        "id": "members_6",
        "category": "has_member",
        "label": {"pt-BR": "6 integrantes", "en": "6 members"},
        "predicate": lambda count: count == 6,
    },
    "members_7": {
        "id": "members_7",
        "category": "has_member",
        "label": {"pt-BR": "7 integrantes", "en": "7 members"},
        "predicate": lambda count: count == 7,
    },
    "members_8": {
        "id": "members_8",
        "category": "has_member",
        "label": {"pt-BR": "8 integrantes", "en": "8 members"},
        "predicate": lambda count: count == 8,
    },
    "members_9": {
        "id": "members_9",
        "category": "has_member",
        "label": {"pt-BR": "9 integrantes", "en": "9 members"},
        "predicate": lambda count: count == 9,
    },
    "members_le_4": {
        "id": "members_le_4",
        "category": "has_member",
        "label": {"pt-BR": "4 ou menos integrantes", "en": "4 or fewer members"},
        "predicate": lambda count: count <= 4,
    },
    "members_le_5": {
        "id": "members_le_5",
        "category": "has_member",
        "label": {"pt-BR": "5 ou menos integrantes", "en": "5 or fewer members"},
        "predicate": lambda count: count <= 5,
    },
    "members_ge_6": {
        "id": "members_ge_6",
        "category": "has_member",
        "label": {"pt-BR": "6 ou mais integrantes", "en": "6 or more members"},
        "predicate": lambda count: count >= 6,
    },
    "members_ge_7": {
        "id": "members_ge_7",
        "category": "has_member",
        "label": {"pt-BR": "7 ou mais integrantes", "en": "7 or more members"},
        "predicate": lambda count: count >= 7,
    },
    "members_ge_8": {
        "id": "members_ge_8",
        "category": "has_member",
        "label": {"pt-BR": "8 ou mais integrantes", "en": "8 or more members"},
        "predicate": lambda count: count >= 8,
    },
}

def _get_label_criterion(entity: Entity) -> dict[str, Any]:
    if entity.wikidata_id in KNOWN_RECORD_LABELS:
        crit_id, label = KNOWN_RECORD_LABELS[entity.wikidata_id]
        return {
            "id": crit_id,
            "category": "record_label",
            "label": label,
            "wikidata_id": entity.wikidata_id,
        }
    crit_id = f"label_{entity.wikidata_id.lower()}"
    pt_name = strip_zero_width(entity.names.get("pt") or entity.names.get("pt-BR") or entity.canonical_name)
    en_name = strip_zero_width(entity.names.get("en") or entity.canonical_name)
    return {
        "id": crit_id,
        "category": "record_label",
        "label": {"pt-BR": pt_name, "en": en_name},
        "wikidata_id": entity.wikidata_id,
    }

def _to_criterion_payload(criterion: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": criterion["id"],
        "category": criterion["category"],
        "label": {
            "pt-BR": criterion["label"]["pt-BR"],
            "en": criterion["label"]["en"],
        },
    }

def cells_meet_high_relevance(
    cells_valid: dict[tuple[int, int], list[str]],
    high_ids: frozenset[str] | None,
) -> bool:
    """True when every cell has at least one high-relevance answer (ADR 056)."""
    if high_ids is None:
        return True
    for r in range(3):
        for c in range(3):
            if not any(qid in high_ids for qid in cells_valid[(r, c)]):
                return False
    return True


def has_distinct_assignment(cell_options: list[list[str]]) -> bool:
    """Return True if there is a distinct assignment for each of the 9 cells.

    Employs maximum bipartite matching with augmenting paths to test the
    system of distinct representatives (SDR) property across the matrix.
    """
    if len(cell_options) != 9:
        return False
    if not all(cell_options):
        return False

    matching: dict[str, int] = {}

    def bpm(cell_idx: int, visited_entities: set[str]) -> bool:
        for entity in cell_options[cell_idx]:
            if entity in visited_entities:
                continue
            visited_entities.add(entity)
            if entity not in matching or bpm(matching[entity], visited_entities):
                matching[entity] = cell_idx
                return True
        return False

    for cell_idx in range(9):
        visited: set[str] = set()
        if not bpm(cell_idx, visited):
            return False
    return len(matching) == 9

def evaluate_group_criteria(
    facts: list[Fact],
    candidate_groups: dict[str, Entity],
    complete_member_groups: set[str] | None = None,
) -> tuple[
    dict[str, set[str]],
    dict[tuple[str, str], list[Evidence]],
    dict[str, dict[str, Any]],
]:
    """Evaluate facts to determine which criteria each accepted group satisfies.

    With ``complete_member_groups``, member count criteria apply only to those
    groups, because a count taken from a partial member list is wrong.

    Returns:
        group_criteria: mapping of group QID to set of satisfied criterion IDs.
        group_evidence: mapping of (group_qid, criterion_id) to supporting Evidence list.
        all_criteria: mapping of criterion ID to full criterion definition.
    """
    group_criteria: dict[str, set[str]] = defaultdict(set)
    group_evidence: dict[tuple[str, str], list[Evidence]] = defaultdict(list)
    all_criteria: dict[str, dict[str, Any]] = {}

    for decade_id, decade_def in DECADE_CRITERIA.items():
        all_criteria[decade_id] = decade_def

    for member_id, member_def in MEMBER_COUNT_CRITERIA.items():
        all_criteria[member_id] = member_def

    for fact in facts:
        if fact.predicate != "formed_on":
            continue
        group_qid = fact.subject.wikidata_id
        if group_qid not in candidate_groups:
            continue
        if not fact.value_time or len(fact.value_time) < 4:
            continue
        try:
            year = int(fact.value_time[:4])
        except ValueError:
            continue

        for decade_id, decade_def in DECADE_CRITERIA.items():
            if decade_def["year_min"] <= year <= decade_def["year_max"]:
                group_criteria[group_qid].add(decade_id)
                group_evidence[(group_qid, decade_id)].extend(fact.evidence)

    for fact in facts:
        if fact.predicate != "record_label":
            continue
        group_qid = fact.subject.wikidata_id
        if group_qid not in candidate_groups:
            continue
        if fact.value_entity is None:
            continue
        crit = _get_label_criterion(fact.value_entity)
        crit_id = crit["id"]
        all_criteria[crit_id] = crit
        group_criteria[group_qid].add(crit_id)
        group_evidence[(group_qid, crit_id)].extend(fact.evidence)

    group_members: dict[str, set[str]] = defaultdict(set)
    group_member_facts: dict[str, list[Fact]] = defaultdict(list)
    for fact in facts:
        if fact.predicate != "has_member":
            continue
        group_qid = fact.subject.wikidata_id
        if group_qid not in candidate_groups:
            continue
        if fact.value_entity is not None:
            group_members[group_qid].add(fact.value_entity.wikidata_id)
            group_member_facts[group_qid].append(fact)

    for group_qid, members in group_members.items():
        count = len(members)
        if count == 0:
            continue
        if complete_member_groups is not None and group_qid not in complete_member_groups:
            continue
        member_ev = [ev for fact in group_member_facts[group_qid] for ev in fact.evidence]
        for member_id, member_def in MEMBER_COUNT_CRITERIA.items():
            if member_def["predicate"](count):
                group_criteria[group_qid].add(member_id)
                group_evidence[(group_qid, member_id)].extend(member_ev)

    return group_criteria, group_evidence, all_criteria

def _are_member_criteria_disjoint(c1: dict[str, Any], c2: dict[str, Any]) -> bool:
    pred1: Callable[[int], bool] | None = c1.get("predicate") or MEMBER_COUNT_CRITERIA.get(c1.get("id", ""), {}).get("predicate")
    pred2: Callable[[int], bool] | None = c2.get("predicate") or MEMBER_COUNT_CRITERIA.get(c2.get("id", ""), {}).get("predicate")
    if pred1 is None or pred2 is None:
        return False
    return _predicates_disjoint(pred1, pred2)

@functools.lru_cache(maxsize=1024)
def _predicates_disjoint(pred1: Callable[[int], bool], pred2: Callable[[int], bool]) -> bool:
    return not any(pred1(n) and pred2(n) for n in range(1, 100))

def _is_valid_axis(axis: tuple[dict[str, Any], ...]) -> bool:
    if len({c["id"] for c in axis}) != len(axis):
        return False
    member_crits = [c for c in axis if c.get("category") == "has_member"]
    for i in range(len(member_crits)):
        for j in range(i + 1, len(member_crits)):
            if not _are_member_criteria_disjoint(member_crits[i], member_crits[j]):
                return False
    return True

MAX_AXIS_SEARCH_STEPS = 20_000

class _AxisSearchBudget:

    KINDS = ("axis pairs", "row axes", "column triples")

    def __init__(self, limit: int = MAX_AXIS_SEARCH_STEPS, seed: str | None = None) -> None:
        self.limit = limit
        self.seed = seed
        self.spent = dict.fromkeys(self.KINDS, 0)

    @property
    def used(self) -> int:
        return sum(self.spent.values())

    def spend(self, kind: str) -> None:
        if self.used >= self.limit:
            detail = ", ".join(f"{count} {name}" for name, count in self.spent.items())
            raise ValueError(
                f"Grid axis search budget exhausted with seed {self.seed!r}: "
                f"used {self.used} of {self.limit} steps ({detail}) "
                "without a solvable 3x3 intersection grid"
            )
        self.spent[kind] += 1

CATEGORY_PARTITIONS: tuple[tuple[tuple[str, ...], tuple[str, ...]], ...] = (
    (("record_label",), ("formed_on",)),
    (("formed_on",), ("record_label",)),
    (("record_label",), ("has_member",)),
    (("has_member",), ("record_label",)),
    (("formed_on",), ("has_member",)),
    (("has_member",), ("formed_on",)),
    (("formed_on", "has_member"), ("record_label",)),
    (("has_member", "formed_on"), ("record_label",)),
    (("record_label", "has_member"), ("formed_on",)),
    (("has_member", "record_label"), ("formed_on",)),
    (("formed_on", "record_label"), ("has_member",)),
    (("record_label", "formed_on"), ("has_member",)),
    (("record_label",), ("formed_on", "has_member")),
    (("record_label",), ("has_member", "formed_on")),
    (("formed_on",), ("record_label", "has_member")),
    (("formed_on",), ("has_member", "record_label")),
    (("has_member",), ("formed_on", "record_label")),
    (("has_member",), ("record_label", "formed_on")),
)

OPEN_CATEGORY = "record_label"

def _axis_slots(spec: tuple[str, ...]) -> tuple[tuple[str, int], ...]:
    if len(spec) == 1:
        return ((spec[0], 3),)
    return ((spec[0], 2), (spec[1], 1))

class _PairBlock:

    def __init__(
        self,
        fixed: tuple[tuple[tuple[dict[str, Any], ...] | None, ...], ...],
        open_items: list[dict[str, Any]],
        open_size: int,
    ) -> None:
        self.fixed = fixed
        self.open_items = open_items
        self.open_size = open_size
        self.size = comb(len(open_items), open_size)

    def pair(self, rank: int) -> tuple[tuple[dict[str, Any], ...], tuple[dict[str, Any], ...]]:
        chosen = tuple(
            self.open_items[position]
            for position in combination_at(rank, len(self.open_items), self.open_size)
        )
        row_axis, col_axis = (
            tuple(
                criterion
                for part in side
                for criterion in (chosen if part is None else part)
            )
            for side in self.fixed
        )
        return row_axis, col_axis

def _curated_pair_blocks(
    active_by_cat: dict[str, list[dict[str, Any]]],
    criterion_groups: dict[str, set[str]],
) -> list[_PairBlock]:
    open_items = active_by_cat.get(OPEN_CATEGORY, [])
    meeting_cache: dict[tuple[str, ...], list[dict[str, Any]]] = {}

    def meets(first: dict[str, Any], second: dict[str, Any]) -> bool:
        return not criterion_groups[first["id"]].isdisjoint(criterion_groups[second["id"]])

    def labels_meeting(axis: tuple[dict[str, Any], ...]) -> list[dict[str, Any]]:
        key = tuple(criterion["id"] for criterion in axis)
        if key not in meeting_cache:
            meeting_cache[key] = [
                item for item in open_items
                if all(meets(item, criterion) for criterion in axis)
            ]
        return meeting_cache[key]

    blocks: list[_PairBlock] = []
    for spec in CATEGORY_PARTITIONS:
        sides = tuple(_axis_slots(side_spec) for side_spec in spec)
        open_slot: tuple[int, int] | None = None
        fixed_choices: list[list[tuple[dict[str, Any], ...]]] = []
        for side_index, slots in enumerate(sides):
            for slot_index, (category, size) in enumerate(slots):
                if category == OPEN_CATEGORY:
                    open_slot = (side_index, slot_index)
                    continue
                fixed_choices.append(
                    list(itertools.combinations(active_by_cat.get(category, []), size))
                )
        for choice in itertools.product(*fixed_choices):
            remaining = iter(choice)
            fixed = tuple(
                tuple(
                    None if (side_index, slot_index) == open_slot else next(remaining)
                    for slot_index in range(len(slots))
                )
                for side_index, slots in enumerate(sides)
            )
            row_fixed, col_fixed = (
                tuple(criterion for part in side if part is not None for criterion in part)
                for side in fixed
            )
            if not (_is_valid_axis(row_fixed) and _is_valid_axis(col_fixed)):
                continue
            if not all(meets(row, col) for row in row_fixed for col in col_fixed):
                continue
            if open_slot is None:
                blocks.append(_PairBlock(fixed, [], 0))
                continue
            open_size = sides[open_slot[0]][open_slot[1]][1]
            other_axis = col_fixed if open_slot[0] == 0 else row_fixed
            block = _PairBlock(fixed, labels_meeting(other_axis), open_size)
            if block.size:
                blocks.append(block)
    return blocks

def _criteria_set(
    row_axis: tuple[dict[str, Any], ...],
    col_axis: tuple[dict[str, Any], ...],
) -> frozenset[str]:
    return frozenset(criterion["id"] for criterion in (*row_axis, *col_axis))

def _find_mixed_axis_grid(
    criteria: list[dict[str, Any]],
    criterion_groups: dict[str, set[str]],
    seed: str,
    avoid: frozenset[frozenset[str]] = frozenset(),
    budget: _AxisSearchBudget | None = None,
    high_ids: frozenset[str] | None = None,
) -> tuple[
    tuple[dict[str, Any], ...],
    tuple[dict[str, Any], ...],
    dict[tuple[int, int], list[str]],
] | None:
    if budget is None:
        budget = _AxisSearchBudget(seed=seed)
    ordered_criteria = sorted(criteria, key=lambda item: item["id"])
    rng = random.Random(
        hashlib.sha256(f"{seed}|mixed-axis-fallback".encode()).digest()
    )
    column_rng = random.Random(
        hashlib.sha256(f"{seed}|mixed-axis-columns".encode()).digest()
    )
    criteria_of_group: dict[str, list[str]] = defaultdict(list)
    for criterion in ordered_criteria:
        for group in criterion_groups[criterion["id"]]:
            criteria_of_group[group].append(criterion["id"])
    meeting: dict[str, set[str]] = defaultdict(set)
    for ids in criteria_of_group.values():
        for criterion_id in ids:
            meeting[criterion_id].update(ids)
    by_id = {criterion["id"]: criterion for criterion in ordered_criteria}
    intersection_cache: dict[tuple[str, str], list[str]] = {}

    def criterion_intersection(row_id: str, col_id: str) -> list[str]:
        key = (row_id, col_id)
        if key not in intersection_cache:
            intersection_cache[key] = sorted(
                criterion_groups[row_id] & criterion_groups[col_id]
            )
        return intersection_cache[key]

    for row_axis in shuffled_combinations(ordered_criteria, 3, rng):
        budget.spend("row axes")
        shared = set.intersection(*(meeting[criterion["id"]] for criterion in row_axis))
        row_cats = {criterion["category"] for criterion in row_axis}
        compatible_columns = [
            by_id[criterion_id]
            for criterion_id in sorted(shared)
            if by_id[criterion_id]["category"] not in row_cats
        ]
        if len(compatible_columns) < 3 or not _is_valid_axis(row_axis):
            continue
        possible_entities: set[str] = set()
        for criterion in compatible_columns:
            for row_criterion in row_axis:
                possible_entities.update(
                    criterion_intersection(row_criterion["id"], criterion["id"])
                )
        if len(possible_entities) < 9:
            continue

        column_rng.shuffle(compatible_columns)

        for col_axis in itertools.combinations(compatible_columns, 3):
            budget.spend("column triples")
            if not _is_valid_axis(col_axis) or _criteria_set(row_axis, col_axis) in avoid:
                continue
            cells_valid = {
                (r, c): criterion_intersection(
                    row_axis[r]["id"], col_axis[c]["id"]
                )
                for r in range(3)
                for c in range(3)
            }
            cell_options = [
                cells_valid[(r, c)] for r in range(3) for c in range(3)
            ]
            if has_distinct_assignment(cell_options) and cells_meet_high_relevance(
                cells_valid, high_ids
            ):
                return row_axis, col_axis, cells_valid

    return None

def _eligible_criteria(
    connection: sqlite3.Connection,
    reference_date: date,
) -> tuple[
    dict[str, Entity],
    dict[str, set[str]],
    dict[tuple[str, str], list[Evidence]],
    dict[str, dict[str, Any]],
    str,
]:
    connection.row_factory = sqlite3.Row
    entities = _load_entities(connection)
    facts, _rejected = _load_facts(connection, entities)
    dataset_version = _dataset_version(connection, entities, reference_date)

    candidate_groups = {
        entity.wikidata_id: entity
        for entity in entities.values()
        if entity.entity_type == "group" and bool(QID_REGEX.match(entity.wikidata_id))
    }

    if len(candidate_groups) < 9:
        raise ValueError(
            f"Insufficient candidate groups: found {len(candidate_groups)}, need at least 9"
        )

    current_members = grid_member_facts(connection, facts, entities, reference_date)
    grid_facts = [f for f in facts if f.predicate != "has_member"] + current_members
    group_criteria, group_evidence, all_criteria = evaluate_group_criteria(
        grid_facts, candidate_groups, {f.subject.wikidata_id for f in current_members}
    )

    criterion_groups: dict[str, set[str]] = defaultdict(set)
    for group_qid, crits in group_criteria.items():
        for crit_id in crits:
            criterion_groups[crit_id].add(group_qid)
    return candidate_groups, criterion_groups, group_evidence, all_criteria, dataset_version

def grid_incompatibility(connection: sqlite3.Connection, grid: dict[str, Any]) -> str | None:
    """Return why a published grid fails the current eligibility policy, or None.

    Structural validity does not show that each answer is still admitted by its
    row and column criteria, for example after member counts stopped counting
    former members. The check uses the grid's own reference date and never
    adds answers; newer eligible groups are not a reason to replace a grid.
    """
    try:
        reference_date = date.fromisoformat(grid["reference_date"])
        _, criterion_groups, _, all_criteria, _ = _eligible_criteria(connection, reference_date)
        for axis in ("row_criteria", "col_criteria"):
            for criterion in grid[axis]:
                if criterion["id"] not in all_criteria:
                    return f"{axis} criterion {criterion['id']!r} is no longer defined"
        for cell in grid["cells"]:
            row_id = grid["row_criteria"][cell["row_index"]]["id"]
            col_id = grid["col_criteria"][cell["col_index"]]["id"]
            admitted = criterion_groups[row_id] & criterion_groups[col_id]
            rejected = sorted(set(cell["valid_entity_ids"]) - admitted)
            if rejected or not cell["valid_entity_ids"]:
                return (
                    f"cell ({cell['row_index']},{cell['col_index']}) {row_id} x {col_id} "
                    f"no longer admits {rejected or 'any answer'} under current eligibility"
                )
    except (KeyError, IndexError, TypeError, ValueError) as exc:
        return f"cannot revalidate grid eligibility: {exc}"
    return None

def _select_axes(
    all_criteria: dict[str, dict[str, Any]],
    criterion_groups: dict[str, set[str]],
    seed: str,
    avoid: frozenset[frozenset[str]] = frozenset(),
    max_search_steps: int = MAX_AXIS_SEARCH_STEPS,
    high_ids: frozenset[str] | None = None,
) -> tuple[
    tuple[dict[str, Any], ...],
    tuple[dict[str, Any], ...],
    dict[tuple[int, int], list[str]],
] | None:
    active_criteria = {
        crit_id: crit
        for crit_id, crit in all_criteria.items()
        if len(criterion_groups[crit_id]) >= 3
    }

    active_by_cat: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for crit in sorted(active_criteria.values(), key=lambda c: (c["category"], c["id"])):
        active_by_cat[crit["category"]].append(crit)

    budget = _AxisSearchBudget(max_search_steps, seed)
    blocks = _curated_pair_blocks(active_by_cat, criterion_groups)
    rng = random.Random(hashlib.sha256(seed.encode("utf-8")).digest())

    for block_index, rank in shuffled_blocks([block.size for block in blocks], rng):
        budget.spend("axis pairs")
        row_criteria, col_criteria = blocks[block_index].pair(rank)
        if _criteria_set(row_criteria, col_criteria) in avoid:
            continue
        cells_valid: dict[tuple[int, int], list[str]] = {}
        solvable = True
        for r in range(3):
            for c in range(3):
                intersection = sorted(
                    criterion_groups[row_criteria[r]["id"]]
                    & criterion_groups[col_criteria[c]["id"]]
                )
                if not intersection:
                    solvable = False
                    break
                cells_valid[(r, c)] = intersection
            if not solvable:
                break

        if not solvable:
            continue

        cells_options_list = [cells_valid[(r, c)] for r in range(3) for c in range(3)]
        if not has_distinct_assignment(cells_options_list):
            continue
        if not cells_meet_high_relevance(cells_valid, high_ids):
            continue

        return row_criteria, col_criteria, cells_valid

    return _find_mixed_axis_grid(
        list(active_criteria.values()),
        criterion_groups,
        seed,
        avoid,
        budget,
        high_ids=high_ids,
    )

def _candidate_payload(
    group: Entity,
    matched_criterion_ids: Iterable[str] = (),
) -> dict[str, Any]:
    names = group_display_labels(group)
    canonical = strip_zero_width(group.canonical_name)
    shown = {canonical, *names.values()}
    source_labels = {
        locale_source_name(group, "pt-BR"),
        locale_source_name(group, "en"),
    }
    aliases = sorted(
        ({strip_zero_width(alias).strip() for alias in group.aliases} | source_labels)
        - shown
        - {""}
    )
    return {
        "id": group.wikidata_id,
        "canonical_name": group.canonical_name,
        "names": names,
        "aliases": aliases,
        "matched_criterion_ids": sorted(matched_criterion_ids),
    }

def generate_intersection_grid(
    connection: sqlite3.Connection,
    seed: str,
    reference_date: date | None = None,
    avoid_criteria_sets: Iterable[frozenset[str]] = (),
    max_search_steps: int = MAX_AXIS_SEARCH_STEPS,
) -> dict[str, Any]:
    """Generate a deterministic, verified 3x3 intersection grid from local facts.

    A grid whose six criteria form a set in ``avoid_criteria_sets`` is never
    chosen. When every solvable grid is in it, the error says so. Each
    selection of axes has a budget of ``max_search_steps`` steps; past it,
    the grid is refused with ValueError.
    """
    avoid = frozenset(frozenset(criteria) for criteria in avoid_criteria_sets)
    if reference_date is None:
        reference_date = DEFAULT_REFERENCE_DATE

    candidate_groups, criterion_groups, group_evidence, all_criteria, dataset_version = (
        _eligible_criteria(connection, reference_date)
    )

    scores = load_daily_relevance_scores(connection)
    preferred_high_ids = high_relevance_ids(scores) if scores else None
    try:
        selection = _select_axes(
            all_criteria,
            criterion_groups,
            seed,
            avoid,
            max_search_steps,
            high_ids=preferred_high_ids,
        )
    except ValueError:
        if preferred_high_ids is None:
            raise
        selection = None
    if selection is None and preferred_high_ids is not None:
        log_relevance_fallback(
            "grid",
            "no solvable board has >=1 high-relevance answer per cell; using prior selection",
        )
        selection = _select_axes(
            all_criteria, criterion_groups, seed, avoid, max_search_steps, high_ids=None
        )
    if (
        selection is None
        and avoid
        and _select_axes(all_criteria, criterion_groups, seed, max_search_steps=max_search_steps)
        is not None
    ):
        raise ValueError(
            f"Every solvable 3x3 intersection grid with seed {seed!r} repeats the criteria "
            f"of a neighbouring day: {sorted(sorted(criteria) for criteria in avoid)}. "
            "The catalog needs more evidence-backed criteria for the grid to vary daily."
        )
    if selection is None:
        coverage = {
            category: len({
                qid
                for criterion_id, groups in criterion_groups.items()
                if all_criteria[criterion_id]["category"] == category
                for qid in groups
            })
            for category in ("formed_on", "record_label", "has_member")
        }
        raise ValueError(
            f"Unable to generate a solvable 3x3 intersection grid with seed {seed!r}; "
            f"evidence-backed group coverage: {coverage}. "
            "Refresh sourced facts before retrying; partial member lists cannot supply counts."
        )
    chosen_row, chosen_col, chosen_cells_data = selection

    row_criteria_payload = [_to_criterion_payload(c) for c in chosen_row]
    col_criteria_payload = [_to_criterion_payload(c) for c in chosen_col]
    board_criterion_ids = {criterion["id"] for criterion in (*chosen_row, *chosen_col)}

    cells_payload: list[dict[str, Any]] = []
    for r in range(3):
        for c in range(3):
            valid_ids = chosen_cells_data[(r, c)]
            r_crit_id = chosen_row[r]["id"]
            c_crit_id = chosen_col[c]["id"]
            all_cell_ev: list[Evidence] = []
            for qid in valid_ids:
                all_cell_ev.extend(group_evidence.get((qid, r_crit_id), ()))
                all_cell_ev.extend(group_evidence.get((qid, c_crit_id), ()))
            serialized_ev = serialize_evidence(all_cell_ev)
            cells_payload.append(
                {
                    "row_index": r,
                    "col_index": c,
                    "valid_entity_ids": valid_ids,
                    "evidence": serialized_ev,
                }
            )

    candidate_pool = [
        _candidate_payload(
            group,
            {
                criterion_id
                for criterion_id in board_criterion_ids
                if group.wikidata_id in criterion_groups.get(criterion_id, ())
            },
        )
        for group in sorted(candidate_groups.values(), key=lambda g: g.wikidata_id)
    ]

    reference_date_str = reference_date.isoformat()
    dimensions = {"rows": 3, "cols": 3}

    hashable_payload = {
        "candidate_pool": candidate_pool,
        "cells": cells_payload,
        "col_criteria": col_criteria_payload,
        "dataset_version": dataset_version,
        "dimensions": dimensions,
        "reference_date": reference_date_str,
        "row_criteria": row_criteria_payload,
        "schema_version": GRID_SCHEMA_VERSION,
    }
    grid_id = hash_payload(hashable_payload)

    grid = {
        "schema_version": GRID_SCHEMA_VERSION,
        "grid_id": grid_id,
        "dataset_version": dataset_version,
        "reference_date": reference_date_str,
        "dimensions": dimensions,
        "row_criteria": row_criteria_payload,
        "col_criteria": col_criteria_payload,
        "cells": cells_payload,
        "candidate_pool": candidate_pool,
    }

    validate_intersection_grid(grid)
    return grid

def _daily_seed(day: date) -> str:
    return f"kpop-grid-daily-{day.isoformat()}"

def _drawn_criteria(connection: sqlite3.Connection, day: date) -> frozenset[str] | None:
    _, criterion_groups, _, all_criteria, _ = _eligible_criteria(connection, day)
    scores = load_daily_relevance_scores(connection)
    preferred_high_ids = high_relevance_ids(scores) if scores else None
    try:
        selection = _select_axes(
            all_criteria, criterion_groups, _daily_seed(day), high_ids=preferred_high_ids
        )
    except ValueError:
        if preferred_high_ids is None:
            raise
        selection = None
    if selection is None and preferred_high_ids is not None:
        selection = _select_axes(
            all_criteria, criterion_groups, _daily_seed(day), high_ids=None
        )
    return None if selection is None else _criteria_set(selection[0], selection[1])

def generate_daily_grid(
    connection: sqlite3.Connection,
    reference_date: date | str | None = None,
    seed: str | None = None,
) -> dict[str, Any]:
    """Generate a deterministic daily 3x3 intersection grid for the given date.

    With the date-derived seed, consecutive dates never get the same six
    criteria. A date with an even ordinal keeps what its seed draws. A date
    with an odd ordinal skips the criteria its seed draws for the day before
    and the day after, both even, so the rule needs no history. When only
    those criteria are solvable, it raises ValueError and the publisher's
    fallback applies. An explicit ``seed`` disables the rule.
    """
    if reference_date is None:
        ref_date = date.fromisoformat(reference_date_today())
    elif isinstance(reference_date, str):
        ref_date = date.fromisoformat(reference_date)
    else:
        ref_date = reference_date

    if seed is not None:
        return generate_intersection_grid(connection, seed=seed, reference_date=ref_date)
    neighbours: set[frozenset[str]] = set()
    if ref_date.toordinal() % 2:
        for day in (ref_date - timedelta(days=1), ref_date + timedelta(days=1)):
            drawn = _drawn_criteria(connection, day)
            if drawn is not None:
                neighbours.add(drawn)
    return generate_intersection_grid(
        connection,
        seed=_daily_seed(ref_date),
        reference_date=ref_date,
        avoid_criteria_sets=neighbours,
    )
