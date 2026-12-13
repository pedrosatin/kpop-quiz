"""Deterministic generation of word search puzzles from audited facts."""

from __future__ import annotations

import hashlib
import random
import re
import sqlite3
from collections import Counter, defaultdict
from datetime import date, datetime, UTC
from typing import Any, NamedTuple
from collections.abc import Callable, Iterable

from .connections_generator import KNOWN_RECORD_LABELS
from .daily_relevance import daily_target_ids, load_daily_relevance_scores, log_relevance_fallback
from .group_relevance_scoring import DAILY_TARGET_MIN_SCORE
from .puzzle_schema import serialize_evidence
from .display_names import GROUP_SHORT_DISPLAY, strip_zero_width
from .quiz_models import Entity, Evidence, Fact
from .quiz_repository import _dataset_version, _load_entities, _load_facts
from .stage_names import with_stage_names
from .quiz_utils import hash_payload
from .word_search_schema import (
    DIRECTIONS,
    WORD_SEARCH_SCHEMA_VERSION,
    extract_word_coordinates as extract_word_coordinates,
    find_word_occurrences as find_word_occurrences,
    normalize_word,
    occurs_only_where_declared,
    validate_word_search_clues,
    validate_word_search_puzzle,
)

QID_REGEX = re.compile(r"^Q[1-9][0-9]*$")

LETTER_WEIGHTS: dict[str, int] = {
    "N": 2375,
    "E": 2088,
    "O": 1920,
    "A": 1787,
    "I": 1583,
    "S": 1046,
    "U": 1038,
    "T": 913,
    "H": 909,
    "R": 906,
    "G": 862,
    "Y": 814,
    "M": 756,
    "L": 646,
    "K": 595,
    "C": 555,
    "J": 488,
    "D": 477,
    "P": 375,
    "B": 356,
    "W": 298,
    "F": 146,
    "V": 132,
    "X": 81,
    "Z": 78,
    "Q": 26,
}

_WEIGHTED_LETTERS = list(LETTER_WEIGHTS.keys())
_WEIGHTS_LIST = list(LETTER_WEIGHTS.values())

class WordCandidate(NamedTuple):
    id: str
    word: str
    canonical_name: str
    labels: dict[str, str]
    clue: dict[str, str] | None
    evidence: list[dict[str, Any]]
    clue_evidence: tuple[dict[str, Any], ...] | list[dict[str, Any]] = ()

    def published_evidence(self) -> list[dict[str, Any]]:
        if self.clue is None or not self.clue_evidence:
            return self.evidence
        return _merge_serialized_evidence(self.evidence, self.clue_evidence)

class ClueOption(NamedTuple):
    """One audited fact that can tell a word apart from the other theme words."""

    kind: str
    text: dict[str, str]
    evidence: tuple[Evidence, ...]

class ThemeDefinition(NamedTuple):
    theme_id: str
    category: str
    target_id: str
    theme: dict[str, str]
    theme_description: dict[str, str] | None
    candidates: list[WordCandidate]
    roster_size: int | None = None

class PlacedWord(NamedTuple):
    candidate: WordCandidate
    start_row: int
    start_col: int
    end_row: int
    end_col: int
    direction: tuple[int, int]

CLUE_KIND_PRIORITY: dict[str, int] = {
    "birth_year": 0,
    "formation_year": 1,
    "record_label": 2,
    "other_group": 3,
}

_YEAR_PRECISION = 9

def _merge_serialized_evidence(*groups: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    unique: dict[tuple[str, str, int, str, str], dict[str, Any]] = {}
    for group in groups:
        for item in group:
            key = (
                item["fact_base_id"],
                item["locator"],
                item["revision_id"],
                item["source_key"],
                item["source_url"],
            )
            unique.setdefault(key, item)
    return [unique[key] for key in sorted(unique)]

def _display_name(entity: Entity, min_dim: int) -> tuple[str, str] | None:
    max_len = min(16, min_dim)
    if entity.display_name:
        stage = strip_zero_width(entity.display_name)
        if 3 <= len(normalize_word(stage)) <= max_len:
            return stage, normalize_word(stage)
    short = GROUP_SHORT_DISPLAY.get(entity.wikidata_id)
    preferred = strip_zero_width(str(short["display"]) if short else entity.canonical_name)
    preferred_norm = normalize_word(preferred)
    if len(preferred_norm) < 3:
        return None

    if len(preferred_norm) <= max_len:
        return preferred, preferred_norm

    names = [
        preferred,
        entity.names.get("pt"),
        entity.names.get("en"),
        *entity.aliases,
    ]
    for name in names:
        if name:
            cleaned = strip_zero_width(name)
            word = normalize_word(cleaned)
            if 3 <= len(word) <= max_len:
                return cleaned, word
    return None

def _build_candidate(
    entity: Entity,
    facts: list[Fact],
    min_dim: int,
) -> WordCandidate | None:
    if not bool(QID_REGEX.match(entity.wikidata_id)):
        return None

    display = _display_name(entity, min_dim)
    if display is None:
        return None
    name, norm = display

    all_evidence: list[Evidence] = []
    for f in facts:
        all_evidence.extend(f.evidence)
    if not all_evidence:
        return None
    if entity.display_name and name == strip_zero_width(entity.display_name):
        all_evidence.extend(entity.display_evidence)

    serialized = serialize_evidence(all_evidence)

    return WordCandidate(
        id=entity.wikidata_id,
        word=norm,
        canonical_name=entity.canonical_name,
        labels={"pt-BR": name, "en": name},
        clue=None,
        evidence=serialized,
    )

def _fact_year(fact: Fact) -> int | None:
    if not fact.value_time:
        return None
    if fact.value_precision is not None and fact.value_precision < _YEAR_PRECISION:
        return None
    match = re.match(r"^[+-]?(\d{4})-", fact.value_time)
    return int(match.group(1)) if match else None

def _year_option(kind: str, facts: list[Fact], text: dict[str, str]) -> ClueOption | None:
    years = {_fact_year(fact) for fact in facts}
    if len(years) != 1 or None in years:
        return None
    (year,) = years
    return ClueOption(
        kind,
        {lang: value.format(year=year) for lang, value in text.items()},
        tuple(ev for fact in facts for ev in fact.evidence),
    )

class _FactIndex:

    def __init__(self, facts: list[Fact]) -> None:
        self.born: dict[str, list[Fact]] = defaultdict(list)
        self.formed: dict[str, list[Fact]] = defaultdict(list)
        self.labels: dict[str, dict[str, tuple[Entity, list[Fact]]]] = defaultdict(dict)
        self.groups: dict[str, dict[str, tuple[Entity, list[Fact]]]] = defaultdict(dict)
        for fact in facts:
            subject_id = fact.subject.wikidata_id
            if fact.predicate == "born_on":
                self.born[subject_id].append(fact)
            elif fact.predicate == "formed_on":
                self.formed[subject_id].append(fact)
            elif fact.predicate == "record_label" and fact.value_entity:
                label = fact.value_entity
                entry = self.labels[subject_id].setdefault(label.wikidata_id, (label, []))
                entry[1].append(fact)
            elif fact.predicate in {"has_member", "member_of"} and fact.value_entity:
                if fact.predicate == "has_member":
                    group, person = fact.subject, fact.value_entity
                else:
                    group, person = fact.value_entity, fact.subject
                entry = self.groups[person.wikidata_id].setdefault(
                    group.wikidata_id, (group, [])
                )
                entry[1].append(fact)

    def birth_year(self, entity: Entity) -> ClueOption | None:
        return _year_option(
            "birth_year",
            self.born.get(entity.wikidata_id, []),
            {"pt-BR": "Nasceu em {year}", "en": "Born in {year}"},
        )

    def formation_year(self, entity: Entity) -> ClueOption | None:
        return _year_option(
            "formation_year",
            self.formed.get(entity.wikidata_id, []),
            {"pt-BR": "Grupo formado em {year}", "en": "Group formed in {year}"},
        )

    def record_labels(self, entity: Entity, exclude: str | None = None) -> list[ClueOption]:
        options = []
        for label_qid, (label, label_facts) in sorted(self.labels.get(entity.wikidata_id, {}).items()):
            if label_qid == exclude:
                continue
            options.append(
                ClueOption(
                    "record_label",
                    {
                        "pt-BR": f"Grupo da gravadora {label.name('pt-BR')}",
                        "en": f"Group from record label {label.name('en')}",
                    },
                    tuple(ev for fact in label_facts for ev in fact.evidence),
                )
            )
        return options

    def other_groups(self, entity: Entity, exclude: str) -> list[ClueOption]:
        options = []
        for group_qid, (group, group_facts) in sorted(self.groups.get(entity.wikidata_id, {}).items()):
            if group_qid == exclude:
                continue
            options.append(
                ClueOption(
                    "other_group",
                    {
                        "pt-BR": f"Também integrante de {group.name('pt-BR')}",
                        "en": f"Also a member of {group.name('en')}",
                    },
                    tuple(ev for fact in group_facts for ev in fact.evidence),
                )
            )
        return options

def _text_key(text: dict[str, str]) -> tuple[str, str]:
    return (text["pt-BR"].strip().casefold(), text["en"].strip().casefold())

def _assign_clues(
    pairs: list[tuple[WordCandidate, list[ClueOption]]],
    theme: dict[str, str],
) -> list[WordCandidate]:
    theme_key = _text_key(theme)
    usable: list[list[ClueOption]] = [
        [
            option
            for option in options
            if option.text["pt-BR"].strip().casefold() != theme_key[0]
            and option.text["en"].strip().casefold() != theme_key[1]
        ]
        for _cand, options in pairs
    ]
    frequency: Counter[tuple[str, str]] = Counter()
    for options in usable:
        frequency.update({_text_key(option.text) for option in options})

    result: list[WordCandidate] = []
    for (cand, _options), options in zip(pairs, usable):
        if not options:
            result.append(cand._replace(clue=None, clue_evidence=()))
            continue
        best = min(
            options,
            key=lambda option: (
                frequency[_text_key(option.text)],
                CLUE_KIND_PRIORITY[option.kind],
                option.text["en"],
            ),
        )
        result.append(
            cand._replace(
                clue=dict(best.text),
                clue_evidence=serialize_evidence(best.evidence),
            )
        )
    return result

def _drop_uninformative_clues(candidates: list[WordCandidate]) -> list[WordCandidate]:
    clued = [cand for cand in candidates if cand.clue is not None]
    if len(clued) >= 2 and len({_text_key(cand.clue) for cand in clued}) == 1:  # type: ignore[arg-type]
        return [cand._replace(clue=None, clue_evidence=()) for cand in candidates]
    return candidates

def _collect_candidates(
    entries: list[tuple[Entity, list[Fact]]],
    min_dim: int,
    clue_options: Callable[[Entity], list[ClueOption | None]],
) -> list[tuple[WordCandidate, list[ClueOption]]]:
    seen_words: set[str] = set()
    seen_qids: set[str] = set()
    pairs: list[tuple[WordCandidate, list[ClueOption]]] = []
    for entity, entity_facts in sorted(entries, key=lambda item: item[0].wikidata_id):
        if entity.wikidata_id in seen_qids:
            continue
        cand = _build_candidate(entity, entity_facts, min_dim)
        if cand is not None and cand.word not in seen_words:
            seen_words.add(cand.word)
            seen_qids.add(cand.id)
            pairs.append((cand, [option for option in clue_options(entity) if option]))
    return pairs

def extract_viable_themes(
    entities: dict[int, Entity],
    facts: list[Fact],
    rows: int,
    cols: int,
    min_candidates: int = 5,
) -> list[ThemeDefinition]:
    """Extract all thematic groups satisfying candidate count thresholds."""
    min_dim = min(rows, cols)
    viable_themes: list[ThemeDefinition] = []
    index = _FactIndex(facts)

    label_groups: dict[str, list[tuple[Entity, list[Fact]]]] = defaultdict(list)
    label_entities: dict[str, Entity] = {}

    for fact in facts:
        if fact.predicate == "record_label" and fact.value_entity:
            label_ent = fact.value_entity
            label_groups[label_ent.wikidata_id].append((fact.subject, [fact]))
            label_entities[label_ent.wikidata_id] = label_ent

    for label_qid, group_entries in label_groups.items():
        label_ent = label_entities[label_qid]
        pt_label = label_ent.name("pt-BR")
        en_label = label_ent.name("en")
        theme = {
            "pt-BR": f"Grupos da gravadora {pt_label}",
            "en": f"Groups from {en_label}",
        }
        pairs = _collect_candidates(
            group_entries,
            min_dim,
            lambda entity, label_qid=label_qid: [
                index.formation_year(entity),
                *index.record_labels(entity, exclude=label_qid),
            ],
        )

        if len(pairs) >= min_candidates:
            if label_qid in KNOWN_RECORD_LABELS:
                theme_id = KNOWN_RECORD_LABELS[label_qid][0]
            else:
                theme_id = f"label_{label_qid.lower()}"

            viable_themes.append(
                ThemeDefinition(
                    theme_id=theme_id,
                    category="record_label",
                    target_id=label_qid,
                    theme=theme,
                    theme_description={
                        "pt-BR": f"Grupos musicais associados à gravadora {pt_label}.",
                        "en": f"Music groups associated with record label {en_label}.",
                    },
                    candidates=_assign_clues(pairs, theme),
                )
            )

    decade_groups: dict[int, list[tuple[Entity, list[Fact]]]] = defaultdict(list)
    for fact in facts:
        if fact.predicate == "formed_on" and fact.value_time:
            match = re.search(r"(\d{4})", fact.value_time)
            if match:
                year = int(match.group(1))
                decade = (year // 10) * 10
                if decade in {1990, 2000, 2010, 2020}:
                    decade_groups[decade].append((fact.subject, [fact]))

    for decade, group_entries in decade_groups.items():
        theme = {
            "pt-BR": f"Grupos dos anos {decade}",
            "en": f"{decade}s Groups",
        }
        pairs = _collect_candidates(
            group_entries,
            min_dim,
            lambda entity: [index.formation_year(entity), *index.record_labels(entity)],
        )

        if len(pairs) >= min_candidates:
            viable_themes.append(
                ThemeDefinition(
                    theme_id=f"formed_{decade}s",
                    category="formed_on",
                    target_id=str(decade),
                    theme=theme,
                    theme_description={
                        "pt-BR": f"Grupos de K-pop formados na década de {decade}.",
                        "en": f"K-pop groups formed in the {decade}s.",
                    },
                    candidates=_assign_clues(pairs, theme),
                )
            )

    members_by_group: dict[str, list[tuple[Entity, list[Fact]]]] = defaultdict(list)
    group_entities: dict[str, Entity] = {}

    for fact in facts:
        if fact.predicate == "has_member" and fact.value_entity:
            group_ent = fact.subject
            member_ent = fact.value_entity
            members_by_group[group_ent.wikidata_id].append((member_ent, [fact]))
            group_entities[group_ent.wikidata_id] = group_ent
        elif fact.predicate == "member_of" and fact.value_entity:
            group_ent = fact.value_entity
            member_ent = fact.subject
            members_by_group[group_ent.wikidata_id].append((member_ent, [fact]))
            group_entities[group_ent.wikidata_id] = group_ent

    for group_qid, member_entries in members_by_group.items():
        group_ent = group_entities[group_qid]
        group_pt = group_ent.name("pt-BR")
        group_en = group_ent.name("en")
        theme = {
            "pt-BR": f"Integrantes do grupo {group_pt}",
            "en": f"Members of {group_en}",
        }
        pairs = _collect_candidates(
            member_entries,
            min_dim,
            lambda entity, group_qid=group_qid: [
                index.birth_year(entity),
                *index.other_groups(entity, exclude=group_qid),
            ],
        )

        if len(pairs) >= min_candidates:
            viable_themes.append(
                ThemeDefinition(
                    theme_id=f"members_{group_qid.lower()}",
                    category="has_member",
                    target_id=group_qid,
                    theme=theme,
                    theme_description={
                        "pt-BR": f"Integrantes documentados do grupo {group_pt}.",
                        "en": f"Documented members of the group {group_en}.",
                    },
                    candidates=_assign_clues(pairs, theme),
                    roster_size=len({member.wikidata_id for member, _facts in member_entries}),
                )
            )

    return viable_themes

def _published_theme_labels(
    theme: ThemeDefinition,
    entities: dict[int, Entity],
    placed_count: int,
) -> tuple[dict[str, str], dict[str, str] | None]:
    if (
        theme.category != "has_member"
        or theme.roster_size is None
        or placed_count >= theme.roster_size
    ):
        return theme.theme, theme.theme_description
    group = next(
        (entity for entity in entities.values() if entity.wikidata_id == theme.target_id),
        None,
    )
    if group is None:
        return theme.theme, theme.theme_description
    group_pt = group.name("pt-BR")
    group_en = group.name("en")
    return (
        {
            "pt-BR": f"{placed_count} integrantes do {group_pt}",
            "en": f"{placed_count} {group_en} members",
        },
        {
            "pt-BR": (
                f"Recorte de {placed_count} de {theme.roster_size} integrantes "
                f"documentados do grupo {group_pt}."
            ),
            "en": (
                f"A selection of {placed_count} of {theme.roster_size} documented "
                f"members of {group_en}."
            ),
        },
    )

def place_words_on_grid(
    candidates: list[WordCandidate],
    rows: int,
    cols: int,
    rng: random.Random,
    max_backtracks: int = 2000,
) -> tuple[list[list[str | None]], list[PlacedWord]] | None:
    """Place candidate words on grid with intersection support and direction variety."""
    grid: list[list[str | None]] = [[None for _ in range(cols)] for _ in range(rows)]
    placed: list[PlacedWord] = []
    dir_usage: Counter[tuple[int, int]] = Counter()

    sorted_candidates = sorted(candidates, key=lambda c: (-len(c.word), c.word))

    def can_place(word: str, r: int, c: int, dr: int, dc: int) -> bool:
        length = len(word)
        er = r + (length - 1) * dr
        ec = c + (length - 1) * dc
        if not (0 <= er < rows and 0 <= ec < cols):
            return False
        for i in range(length):
            cell = grid[r + i * dr][c + i * dc]
            if cell is not None and cell != word[i]:
                return False
        return True

    def apply_word(word: str, r: int, c: int, dr: int, dc: int) -> None:
        for i in range(len(word)):
            grid[r + i * dr][c + i * dc] = word[i]
        dir_usage[(dr, dc)] += 1

    def revert_word(
        r: int, c: int, dr: int, dc: int, original: list[str | None]
    ) -> None:
        for i, original_char in enumerate(original):
            grid[r + i * dr][c + i * dc] = original_char
        dir_usage[(dr, dc)] -= 1

    step_counter = [0]

    def backtrack(idx: int) -> bool:
        step_counter[0] += 1
        if step_counter[0] > max_backtracks:
            return False
        if idx == len(sorted_candidates):
            return True

        cand = sorted_candidates[idx]
        word = cand.word
        length = len(word)

        shuffled_dirs = list(DIRECTIONS)
        rng.shuffle(shuffled_dirs)
        sorted_dirs = sorted(shuffled_dirs, key=lambda d: dir_usage[d])

        candidate_positions: list[tuple[int, int, int, int]] = []
        for dr, dc in sorted_dirs:
            dir_positions: list[tuple[int, int, int, int]] = []
            for r in range(rows):
                for c in range(cols):
                    if can_place(word, r, c, dr, dc):
                        dir_positions.append((r, c, dr, dc))
            rng.shuffle(dir_positions)
            candidate_positions.extend(dir_positions)

        for r, c, dr, dc in candidate_positions:
            er = r + (length - 1) * dr
            ec = c + (length - 1) * dc
            original = [grid[r + i * dr][c + i * dc] for i in range(length)]
            apply_word(word, r, c, dr, dc)
            placed_item = PlacedWord(
                candidate=cand,
                start_row=r,
                start_col=c,
                end_row=er,
                end_col=ec,
                direction=(dr, dc),
            )
            placed.append(placed_item)

            if backtrack(idx + 1):
                return True

            placed.pop()
            revert_word(r, c, dr, dc, original)

        return False

    success = backtrack(0)
    if success:
        return grid, placed
    return None

def fill_empty_cells_and_verify(
    grid: list[list[str | None]],
    placed: list[PlacedWord],
    rng: random.Random,
    max_fill_attempts: int = 50,
) -> list[list[str]] | None:
    """Fill empty grid cells with weighted characters and verify word uniqueness."""
    rows = len(grid)
    cols = len(grid[0])
    empty_cells = [(r, c) for r in range(rows) for c in range(cols) if grid[r][c] is None]

    for _ in range(max_fill_attempts):
        completed: list[list[str]] = [
            [cell if cell is not None else "" for cell in row] for row in grid
        ]
        drawn_letters = rng.choices(_WEIGHTED_LETTERS, weights=_WEIGHTS_LIST, k=len(empty_cells))
        for (r, c), char in zip(empty_cells, drawn_letters):
            completed[r][c] = char

        spurious = not all(
            occurs_only_where_declared(
                completed, p.candidate.word, (p.start_row, p.start_col, p.end_row, p.end_col)
            )
            for p in placed
        )

        if not spurious:
            return completed

    return None

class WordSearchFallback(NamedTuple):
    """Record of a day whose first drawn theme could not be placed.

    ``failed_theme_ids`` lists every theme tried and abandoned, in order, the
    drawn theme first; ``used_theme_id`` is the theme that was published.
    """

    requested_theme_id: str
    used_theme_id: str
    failed_theme_ids: tuple[str, ...]

def _place_theme(
    theme: ThemeDefinition,
    rows: int,
    cols: int,
    rng: random.Random,
) -> tuple[list[list[str]], list[PlacedWord]] | None:
    candidates_pool = sorted(theme.candidates, key=lambda c: (c.word, c.id))
    min_select = min(len(candidates_pool), 6)
    max_select = min(len(candidates_pool), 10)
    target_count = rng.randint(min_select, max_select)

    attempts = 0
    while attempts < 30:
        attempts += 1
        subset = rng.sample(candidates_pool, target_count)
        placement_result = place_words_on_grid(subset, rows, cols, rng)
        if placement_result is not None:
            raw_grid, placed_words = placement_result
            completed_grid = fill_empty_cells_and_verify(raw_grid, placed_words, rng)
            if completed_grid is not None:
                return completed_grid, placed_words

        if attempts % 10 == 0 and target_count > min_select:
            target_count -= 1
    return None

def _fallback_digest(seed: str, theme_id: str) -> bytes:
    return hashlib.sha256(f"{seed}\x00theme-fallback\x00{theme_id}".encode()).digest()

def _fallback_rng(seed: str, theme: ThemeDefinition) -> random.Random:
    return random.Random(_fallback_digest(seed, theme.theme_id))

def _fallback_order(
    seed: str,
    themes: list[ThemeDefinition],
    drawn: ThemeDefinition,
) -> list[ThemeDefinition]:
    others = [theme for theme in themes if theme.theme_id != drawn.theme_id]
    return sorted(others, key=lambda t: (_fallback_digest(seed, t.theme_id), t.theme_id))

def generate_word_search_puzzle(
    connection: sqlite3.Connection,
    seed: str,
    reference_date: date | None = None,
    theme_filter: str | None = None,
    rows: int = 12,
    cols: int = 12,
) -> dict[str, Any]:
    """Deterministically generate a word search puzzle from audited database facts.

    Raises ValueError if parameters are invalid or database contains insufficient facts.
    See ``generate_word_search_puzzle_with_fallback`` for the theme fallback policy.
    """
    puzzle, _fallback = generate_word_search_puzzle_with_fallback(
        connection, seed, reference_date, theme_filter, rows, cols
    )
    return puzzle

def generate_word_search_puzzle_with_fallback(
    connection: sqlite3.Connection,
    seed: str,
    reference_date: date | None = None,
    theme_filter: str | None = None,
    rows: int = 12,
    cols: int = 12,
) -> tuple[dict[str, Any], WordSearchFallback | None]:
    """Generate a puzzle and report when the drawn theme had to be replaced.

    The seed draws one theme. When that theme cannot be placed within the
    fixed budget, the remaining themes (those matching ``theme_filter`` when
    given) are tried one by one in an order fixed by the seed, each with its
    own random stream, under the same budget and the same validators. The
    second element is None when the drawn theme succeeded, which is the only
    case that existed before the fallback and publishes the same bytes. When
    no theme can be placed, ValueError names every theme tried and nothing is
    returned.
    """
    if not (8 <= rows <= 16):
        raise ValueError("rows must be an integer between 8 and 16")
    if not (8 <= cols <= 16):
        raise ValueError("cols must be an integer between 8 and 16")

    if reference_date is None:
        reference_date = datetime.now(UTC).date()

    connection.row_factory = sqlite3.Row
    entities = with_stage_names(connection, _load_entities(connection))
    facts, _rejected = _load_facts(connection, entities)
    dataset_version = _dataset_version(connection, entities, reference_date)

    viable_themes = extract_viable_themes(entities, facts, rows, cols)
    if not viable_themes:
        raise ValueError("No viable themes found in database for word search puzzle")

    if theme_filter is not None:
        q = theme_filter.strip().lower()
        matched = [
            t
            for t in viable_themes
            if q == t.theme_id.lower()
            or q in t.theme_id.lower()
            or q in t.theme["pt-BR"].lower()
            or q in t.theme["en"].lower()
            or q in t.category.lower()
            or q == t.target_id.lower()
        ]
        if not matched:
            raise ValueError(f"No viable theme matches filter: {theme_filter}")
        viable_themes = matched

    viable_themes.sort(key=lambda t: (t.category, t.theme_id))

    scores = load_daily_relevance_scores(connection)
    high_ids = daily_target_ids(scores) if scores else None

    def theme_meets_floor(theme: ThemeDefinition) -> bool:
        if high_ids is None:
            return True
        if theme.category == "has_member":
            return theme.target_id in high_ids
        high_candidates = sum(1 for cand in theme.candidates if cand.id in high_ids)
        return high_candidates >= 3

    preferred_themes = (
        [theme for theme in viable_themes if theme_meets_floor(theme)]
        if high_ids is not None
        else list(viable_themes)
    )
    theme_pools = (
        [preferred_themes, viable_themes]
        if high_ids is not None and preferred_themes
        else [viable_themes]
    )
    if high_ids is not None and not preferred_themes:
        log_relevance_fallback(
            "word-search",
            f"no viable theme meets score >={DAILY_TARGET_MIN_SCORE}; using prior selection",
        )

    seed_bytes = hashlib.sha256(seed.encode("utf-8")).digest()
    seed_rng = random.Random(seed_bytes)
    if high_ids is None:
        draw_pool = viable_themes
    elif preferred_themes:
        draw_pool = preferred_themes
    else:
        draw_pool = viable_themes

    chosen_theme = seed_rng.choice(draw_pool)
    placed_theme = _place_theme(chosen_theme, rows, cols, seed_rng)
    fallback: WordSearchFallback | None = None
    if placed_theme is None:
        failed = [chosen_theme.theme_id]
        search_pool = viable_themes
        for other in _fallback_order(seed, search_pool, chosen_theme):
            placed_theme = _place_theme(other, rows, cols, _fallback_rng(seed, other))
            if placed_theme is not None:
                if (
                    high_ids is not None
                    and preferred_themes
                    and other.theme_id not in {theme.theme_id for theme in preferred_themes}
                ):
                    log_relevance_fallback(
                        "word-search",
                        "preferred high-relevance themes failed to place; using prior selection",
                    )
                fallback = WordSearchFallback(
                    requested_theme_id=chosen_theme.theme_id,
                    used_theme_id=other.theme_id,
                    failed_theme_ids=tuple(failed),
                )
                chosen_theme = other
                break
            failed.append(other.theme_id)
        else:
            raise ValueError(
                f"Failed to place word search grid for theme {chosen_theme.theme_id} within budget; "
                f"none of the {len(viable_themes)} candidate themes could be placed "
                f"({', '.join(failed)})"
            )
    final_grid, final_placed = placed_theme

    ordered_placed = sorted(final_placed, key=lambda item: item.candidate.word)
    final_candidates = _drop_uninformative_clues([p.candidate for p in ordered_placed])
    words_payload: list[dict[str, Any]] = []
    for p, candidate in zip(ordered_placed, final_candidates):
        word_entry: dict[str, Any] = {
            "id": candidate.id,
            "word": candidate.word,
            "canonical_name": candidate.canonical_name,
            "labels": candidate.labels,
            "start_row": p.start_row,
            "start_col": p.start_col,
            "end_row": p.end_row,
            "end_col": p.end_col,
            "evidence": candidate.published_evidence(),
        }
        if candidate.clue is not None:
            word_entry["clue"] = candidate.clue
        words_payload.append(word_entry)

    theme_labels, theme_description = _published_theme_labels(
        chosen_theme, entities, len(words_payload)
    )
    reference_date_str = reference_date.isoformat()
    dimensions = {"rows": rows, "cols": cols}

    hashable_payload: dict[str, Any] = {
        "dataset_version": dataset_version,
        "dimensions": dimensions,
        "grid": final_grid,
        "reference_date": reference_date_str,
        "schema_version": WORD_SEARCH_SCHEMA_VERSION,
        "theme": theme_labels,
        "words": words_payload,
    }
    if theme_description is not None:
        hashable_payload["theme_description"] = theme_description

    puzzle_id = hash_payload(hashable_payload)

    puzzle: dict[str, Any] = {
        "schema_version": WORD_SEARCH_SCHEMA_VERSION,
        "puzzle_id": puzzle_id,
        "dataset_version": dataset_version,
        "reference_date": reference_date_str,
        "theme": theme_labels,
        "dimensions": dimensions,
        "grid": final_grid,
        "words": words_payload,
    }
    if theme_description is not None:
        puzzle["theme_description"] = theme_description

    validate_word_search_puzzle(puzzle)
    validate_word_search_clues(puzzle)
    return puzzle, fallback
