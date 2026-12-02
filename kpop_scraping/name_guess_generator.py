"""Deterministic generation of K-pop name guess puzzles from audited facts."""

from __future__ import annotations

import hashlib
import random
import re
import sqlite3
from collections import defaultdict
from datetime import date, datetime, timezone
from typing import Any

from .daily_relevance import (
    entity_relevance_score,
    group_scores_for_people,
    load_daily_relevance_scores,
    prefer_floor,
)
from .display_names import group_display_labels, strip_zero_width
from .group_relevance_scoring import DAILY_TARGET_MIN_SCORE, meets_relevance_floor
from .name_guess_schema import (
    NAME_GUESS_SCHEMA_VERSION,
    normalize_name,
    validate_name_guess_puzzle,
)
from .puzzle_schema import serialize_evidence
from .quiz_models import Entity, Evidence, Fact
from .quiz_repository import _dataset_version, _load_entities, _load_facts
from .release_quiz_drafts import _contains_identity, _group_identities
from .stage_names import with_stage_names
from .quiz_utils import hash_payload

QID_REGEX = re.compile(r"^Q[1-9][0-9]*$")

CURATED_SUPPLEMENTAL_VOCABULARY: dict[int, list[str]] = {
    3: [
        "BTS",
        "EXO",
        "NCT",
        "CIX",
        "DIA",
        "AOA",
        "CLC",
        "GOT",
    ],
    4: [
        "KARA",
        "ITZY",
        "EXID",
        "KARD",
        "BTOB",
        "VIXX",
        "WJSN",
        "TVXQ",
        "EPEX",
    ],
    5: [
        "TWICE",
        "AESPA",
        "STAYC",
        "LOONA",
        "FIFTY",
        "BRAVE",
        "HELLO",
        "ALICE",
        "APRIL",
        "LIGHT",
        "DREAM",
        "SHINE",
        "VIVIZ",
        "TRIBE",
        "CRAXY",
        "OMEGA",
        "JISOO",
        "MBLAQ",
        "MINHO",
        "FELIX",
        "ALPHA",
    ],
    6: [
        "KEPLER",
        "SECRET",
        "PURPLE",
        "SISTAR",
        "WINNER",
        "SHINEE",
        "JENNIE",
        "SUPERM",
    ],
    7: [
        "RAINBOW",
        "SHINHWA",
        "MAMAMOO",
        "ENHYPEN",
        "TEMPEST",
        "BILLLIE",
    ],
    8: [
        "NEWJEANS",
        "PENTAGON",
        "TREASURE",
        "EVERGLOW",
    ],
}

def _formation_year(fact: Fact) -> int | None:
    if fact.predicate != "formed_on" or not fact.value_time:
        return None
    match = re.match(r"^\+?(\d{4})(?:-|$)", fact.value_time)
    if match:
        year = int(match[1])
        if 1900 <= year <= 2100:
            return year
    return None

def _unambiguous_relation(facts: list[Fact], predicate: str) -> Fact | None:
    relations = {
        fact.value_entity.wikidata_id: fact
        for fact in facts
        if fact.predicate == predicate and fact.value_entity and fact.evidence
    }
    return next(iter(relations.values())) if len(relations) == 1 else None

def _sourced_hint(pt: str, en: str, fact: Fact) -> dict[str, Any]:
    return {"text": {"pt-BR": pt, "en": en}, "evidence": serialize_evidence(fact.evidence)}

def _reveals_target(entity: Entity, *names: str) -> bool:
    identities = _group_identities(entity)
    if entity.display_name:
        identities = (*identities, (entity.display_name, True))
    return any(
        _contains_identity(name, identity, allow_short=allow_short)
        for name in names
        for identity, allow_short in identities
    )

def _extract_clues_and_evidence(
    entity: Entity,
    entity_facts: list[Fact],
) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    all_evidence: list[Evidence] = []
    for fact in entity_facts:
        all_evidence.extend(fact.evidence)
    if not all_evidence:
        raise ValueError(f"Target entity {entity.wikidata_id} has no evidence")
    serialized_evidence = serialize_evidence([*all_evidence, *entity.display_evidence])

    formation_year = None
    agency_dict = None
    members_count = None
    hints = []

    if entity.entity_type == "group":
        formations = {
            year: fact
            for fact in entity_facts
            if fact.evidence and (year := _formation_year(fact)) is not None
        }
        if len(formations) == 1:
            formation_year, formation = next(iter(formations.items()))
            decade = formation_year // 10 * 10
            hints.append(_sourced_hint(
                f"Grupo formado na década de {decade}.",
                f"Group formed in the {decade}s.",
                formation,
            ))

        label = _unambiguous_relation(entity_facts, "record_label")
        if label and (organization := label.value_entity):
            agency_dict = {
                locale: strip_zero_width(organization.name(locale))
                for locale in ("pt-BR", "en")
            }
            if not _reveals_target(entity, *agency_dict.values()):
                hints.append(_sourced_hint(
                    f"Gravadora: {agency_dict['pt-BR']}.",
                    f"Record label: {agency_dict['en']}.",
                    label,
                ))

        member_facts = [f for f in entity_facts if f.predicate == "has_member"]
        if member_facts:
            count = len(member_facts)
            if 1 <= count <= 50:
                members_count = count

    elif entity.entity_type == "person":
        membership = _unambiguous_relation(entity_facts, "member_of")
        if membership and (group := membership.value_entity):
            names = group_display_labels(group)
            if not _reveals_target(entity, *names.values()):
                hints.append(_sourced_hint(
                    f"Vínculo com o grupo {names['pt-BR']}.",
                    f"Associated group: {names['en']}.",
                    membership,
                ))

    desc_pt_parts: list[str] = []
    desc_en_parts: list[str] = []

    if entity.entity_type == "group":
        if members_count is not None:
            desc_pt_parts.append(f"Grupo musical com {members_count} integrantes")
            desc_en_parts.append(f"K-pop group with {members_count} members")
        else:
            desc_pt_parts.append("Grupo musical do universo K-pop")
            desc_en_parts.append("K-pop music group")

        if formation_year is not None:
            desc_pt_parts.append(f"formado em {formation_year}")
            desc_en_parts.append(f"formed in {formation_year}")

        if agency_dict is not None:
            desc_pt_parts.append(f"com a gravadora {agency_dict['pt-BR']}")
            desc_en_parts.append(f"on the label {agency_dict['en']}")
    else:
        desc_pt_parts.append("Artista e personalidade musical do K-pop")
        desc_en_parts.append("K-pop artist and music performer")

    description = {
        "pt-BR": " ".join(desc_pt_parts) + ".",
        "en": " ".join(desc_en_parts) + ".",
    }

    clues: dict[str, Any] = {"description": description}
    if formation_year is not None:
        clues["debut_year"] = formation_year
    if agency_dict is not None:
        clues["agency"] = agency_dict
    if members_count is not None:
        clues["members_count"] = members_count

    if hints:
        clues["hints"] = hints

    return clues, serialized_evidence

def generate_name_guess_puzzle(
    connection: sqlite3.Connection,
    seed: str,
    reference_date: date | None = None,
    word_length: int | None = None,
    max_attempts: int = 6,
) -> dict[str, Any]:
    """Deterministically generate a name guess puzzle from audited database facts.

    Raises ValueError if the database contains insufficient entities or evidence.
    """
    if reference_date is None:
        reference_date = datetime.now(timezone.utc).date()

    if not (4 <= max_attempts <= 8):
        raise ValueError("max_attempts must be an integer between 4 and 8")

    if word_length is not None and not (3 <= word_length <= 10):
        raise ValueError("word_length must be an integer between 3 and 10")

    connection.row_factory = sqlite3.Row
    entities = with_stage_names(connection, _load_entities(connection))
    facts, _rejected = _load_facts(connection, entities)
    dataset_version = _dataset_version(connection, entities, reference_date)

    facts_by_subject: dict[str, list[Fact]] = defaultdict(list)
    for fact in facts:
        facts_by_subject[fact.subject.wikidata_id].append(fact)

    eligible_candidates: list[tuple[Entity, str, list[Fact]]] = []
    for entity in sorted(entities.values(), key=lambda e: e.wikidata_id):
        if not bool(QID_REGEX.match(entity.wikidata_id)):
            continue
        norm = normalize_name(entity.display_name or entity.canonical_name)
        if not (3 <= len(norm) <= 10):
            continue
        if word_length is not None and len(norm) != word_length:
            continue
        entity_facts = facts_by_subject.get(entity.wikidata_id, [])
        has_evidence = any(f.evidence for f in entity_facts)
        if has_evidence:
            eligible_candidates.append((entity, norm, entity_facts))

    if not eligible_candidates:
        msg = "No eligible entities with evidence found in database"
        if word_length is not None:
            msg += f" for word length {word_length}"
        raise ValueError(msg)

    by_length: dict[int, list[tuple[Entity, str, list[Fact]]]] = defaultdict(list)
    for candidate in eligible_candidates:
        by_length[len(candidate[1])].append(candidate)

    seed_bytes = hashlib.sha256(seed.encode("utf-8")).digest()
    rng = random.Random(seed_bytes)

    if word_length is None:
        available_lengths = sorted(by_length.keys())
        chosen_length = rng.choice(available_lengths)
    else:
        chosen_length = word_length

    target_pool = by_length[chosen_length]
    target_pool.sort(key=lambda item: (item[1], item[0].wikidata_id))
    group_scores = load_daily_relevance_scores(connection)
    if group_scores:
        person_scores = group_scores_for_people(facts, group_scores)

        def _score(item: tuple[Entity, str, list[Fact]]) -> int | None:
            entity, _norm, _facts = item
            return entity_relevance_score(
                entity.wikidata_id, entity.entity_type, group_scores, person_scores
            )

        above_floor = [
            item
            for item in target_pool
            if meets_relevance_floor(_score(item), DAILY_TARGET_MIN_SCORE)
        ]
        target_pool, _ = prefer_floor(
            above_floor,
            target_pool,
            game="name-guess",
            detail=(
                f"no target of length {chosen_length} meets score "
                f">={DAILY_TARGET_MIN_SCORE}"
            ),
        )
    target_entity, target_normalized, target_facts = rng.choice(target_pool)

    clues, serialized_evidence = _extract_clues_and_evidence(
        target_entity, target_facts
    )

    guesses_set: set[str] = {target_normalized}

    for entity in entities.values():
        all_names = (
            entity.canonical_name,
            *entity.names.values(),
            *entity.aliases,
            *((entity.display_name,) if entity.display_name else ()),
        )
        for name in all_names:
            norm_alias = normalize_name(name)
            if len(norm_alias) == chosen_length and norm_alias.isalpha():
                guesses_set.add(norm_alias)

    for supplemental in CURATED_SUPPLEMENTAL_VOCABULARY.get(chosen_length, ()):
        if len(supplemental) == chosen_length and supplemental.isalpha():
            guesses_set.add(supplemental)

    valid_guesses = sorted(guesses_set)

    target_payload: dict[str, Any] = {
        "id": target_entity.wikidata_id,
        "canonical_name": target_entity.canonical_name,
        "normalized_name": target_normalized,
        "labels": (
            group_display_labels(target_entity)
            if target_entity.entity_type == "group"
            else {
                "pt-BR": target_entity.display_name,
                "en": target_entity.display_name,
            }
            if target_entity.display_name
            else {
                "pt-BR": strip_zero_width(
                    target_entity.names.get("pt")
                    or target_entity.names.get("pt-BR")
                    or target_entity.canonical_name
                ),
                "en": strip_zero_width(
                    target_entity.names.get("en") or target_entity.canonical_name
                ),
            }
        ),
        "entity_type": (
            target_entity.entity_type
            if target_entity.entity_type in {"group", "person"}
            else "group"
        ),
        "clues": clues,
        "evidence": serialized_evidence,
    }

    reference_date_str = reference_date.isoformat()

    hashable_payload = {
        "dataset_version": dataset_version,
        "max_attempts": max_attempts,
        "reference_date": reference_date_str,
        "schema_version": NAME_GUESS_SCHEMA_VERSION,
        "target": target_payload,
        "valid_guesses": valid_guesses,
        "word_length": chosen_length,
    }
    puzzle_id = hash_payload(hashable_payload)

    puzzle: dict[str, Any] = {
        "schema_version": NAME_GUESS_SCHEMA_VERSION,
        "puzzle_id": puzzle_id,
        "dataset_version": dataset_version,
        "reference_date": reference_date_str,
        "word_length": chosen_length,
        "max_attempts": max_attempts,
        "target": target_payload,
        "valid_guesses": valid_guesses,
    }

    validate_name_guess_puzzle(puzzle)
    return puzzle
