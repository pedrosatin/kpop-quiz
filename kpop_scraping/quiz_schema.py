"""Schema checks and atomic JSON writes for published quiz artifacts."""

from __future__ import annotations

import contextlib
import os
import re
import tempfile
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from .media_registry import validate_licensed_media
from .storage import canonical_json

DATASET_SCHEMA_VERSION = "kpop-quiz-dataset-v2"
SESSION_SCHEMA_VERSION = "kpop-quiz-session-v2"
REPORT_SCHEMA_VERSION = "kpop-quiz-generation-report-v4"
QUESTION_TYPES = frozenset(
    {
        "formation_year",
        "member_at_date",
        "birth_date_or_place",
        "age_on_date",
        "group_for_member",
        "member_for_group",
        "group_for_record_label",
        "record_label_for_group",
        "chronological_comparison",
        "release_for_group",
        "group_for_release",
        "release_year",
        "earliest_release",
    }
)
DATASET_FIELDS = frozenset(
    {
        "dataset_version", "generator_version", "language_variant_count",
        "languages", "logical_question_count", "questions", "reference_date",
        "schema_version", "source_policy_version", "template_version",
    }
)
QUESTION_OPTIONAL_FIELDS = frozenset({"media", "decades", "group_relevance_score"})
QUESTION_FIELDS = frozenset(
    {
        "answer_option_id", "base_logical_id", "base_points", "challenge_rating", "clues_available",
        "clues_shown", "play_mode", "evidence", "explanation", "hint_cost",
        "fact_base_ids", "group_ids", "decades", "group_relevance_score",
        "id", "language", "logical_id",
        "media", "options", "prompt", "reference_date", "semantic_id", "theme", "type",
    }
)
QUESTION_REQUIRED_FIELDS = QUESTION_FIELDS - QUESTION_OPTIONAL_FIELDS

def validate_dataset(payload: dict[str, Any]) -> None:
    _require(isinstance(payload, dict), "dataset")
    _require(payload.get("schema_version") == DATASET_SCHEMA_VERSION, "schema_version")
    _require(set(payload) == DATASET_FIELDS, "dataset fields")
    _require_hash(payload.get("dataset_version"), "dataset_version")
    reference_date = payload.get("reference_date")
    _require_date(reference_date, "reference_date")
    for field in ("generator_version", "template_version", "source_policy_version"):
        _require(isinstance(payload.get(field), str) and payload[field], field)
    languages = payload.get("languages")
    _require(
        isinstance(languages, list)
        and languages
        and len(languages) == len(set(languages))
        and set(languages) <= {"pt-BR", "en"},
        "languages",
    )
    questions = payload.get("questions")
    _require(isinstance(questions, list), "questions")
    ids: set[str] = set()
    logical_languages: set[tuple[str, str, str]] = set()
    languages_by_logical_id: dict[str, set[str]] = defaultdict(set)
    modes_by_logical_language: dict[tuple[str, str], set[str]] = defaultdict(set)
    semantic_languages: set[tuple[str, str, str]] = set()
    variants_by_logical_language: dict[
        tuple[str, str], dict[str, dict[str, Any]]
    ] = defaultdict(dict)
    for question in questions:
        _validate_question(question)
        _require(question["reference_date"] == reference_date, "question reference_date")
        _require(question["language"] in languages, "question language")
        _require(question["id"] not in ids, "duplicate question id")
        ids.add(question["id"])
        key = (question["logical_id"], question["language"], question["play_mode"])
        _require(key not in logical_languages, "duplicate logical question mode and language")
        logical_languages.add(key)
        languages_by_logical_id[question["logical_id"]].add(question["language"])
        modes_by_logical_language[
            (question["logical_id"], question["language"])
        ].add(question["play_mode"])
        variants_by_logical_language[
            (question["logical_id"], question["language"])
        ][question["play_mode"]] = question
        semantic_key = (
            question["semantic_id"], question["language"], question["play_mode"]
        )
        _require(semantic_key not in semantic_languages, "duplicate semantic question language")
        semantic_languages.add(semantic_key)
    _require(
        payload.get("logical_question_count") == len(languages_by_logical_id),
        "logical_question_count",
    )
    _require(
        all(value == set(languages) for value in languages_by_logical_id.values()),
        "logical question languages",
    )
    _require(
        all(
            modes == {"assisted", "standard", "expert"}
            for modes in modes_by_logical_language.values()
        ),
        "logical question play modes",
    )
    for variants in variants_by_logical_language.values():
        standard_question = variants["standard"]
        standard = mode_neutral_question(standard_question, standard_question)
        _require(
            all(
                mode_neutral_question(question, standard_question) == standard
                for question in variants.values()
            ),
            "play mode question equivalence",
        )
    _require(payload.get("language_variant_count") == len(questions), "language_variant_count")

def validate_session(payload: dict[str, Any]) -> None:
    _require(isinstance(payload, dict), "session")
    _require(payload.get("schema_version") == SESSION_SCHEMA_VERSION, "schema_version")
    _require(
        set(payload) == {"schema_version", "dataset_version", "session_id", "config", "questions"},
        "session fields",
    )
    _require_hash(payload.get("dataset_version"), "dataset_version")
    _require_hash(payload.get("session_id"), "session_id")
    config = payload.get("config")
    _require(isinstance(config, dict), "config")
    _require(
        set(config) == {"language", "seed", "theme", "group_id", "play_mode", "timer_seconds"}
        or set(config) == {"language", "seed", "theme", "group_id", "play_mode", "timer_seconds", "decade"},
        "config fields",
    )
    _require(config.get("language") in {"pt-BR", "en"}, "config.language")
    _require(isinstance(config.get("seed"), str), "config.seed")
    _require(
        config.get("theme") is None
        or (isinstance(config["theme"], str) and bool(config["theme"])),
        "config.theme",
    )
    _require(
        config.get("group_id") is None
        or (isinstance(config["group_id"], str) and bool(config["group_id"])),
        "config.group_id",
    )
    _require(config.get("play_mode") in {"assisted", "standard", "expert"}, "config.play_mode")
    _require(config.get("decade") is None or config["decade"] in {1990, 2000, 2010, 2020}, "config.decade")
    timer = config.get("timer_seconds")
    _require(timer is None or (type(timer) is int and timer > 0), "config.timer_seconds")
    questions = payload.get("questions")
    _require(isinstance(questions, list) and len(questions) == 10, "questions")
    ids: set[str] = set()
    semantic_ids: set[str] = set()
    for question in questions:
        _validate_question(question)
        _require(question["language"] == config["language"], "question language")
        _require(config["theme"] is None or question["theme"] == config["theme"], "question theme")
        _require(
            config["group_id"] is None or config["group_id"] in question["group_ids"],
            "question group",
        )
        _require(config.get("decade") is None or config["decade"] in question.get("decades", []), "question decade")
        _require(
            question["play_mode"] == config["play_mode"],
            "question play mode",
        )
        _require(question["id"] not in ids, "duplicate session question id")
        _require(question["semantic_id"] not in semantic_ids, "duplicate session semantic id")
        ids.add(question["id"])
        semantic_ids.add(question["semantic_id"])

def validate_report(payload: dict[str, Any]) -> None:
    _require(isinstance(payload, dict), "report")
    _require(payload.get("schema_version") == REPORT_SCHEMA_VERSION, "schema_version")
    _require(
        set(payload)
        == {
            "accepted_by_predicate", "accepted_by_template", "accepted_by_type",
            "accepted_distinct_fact_bases", "accepted_logical",
            "clue_coverage", "clue_eligible_base_questions",
            "dataset_version", "language_variants", "rejected_by_reason",
            "schema_version", "variants_by_play_mode", "variants_by_language",
        },
        "report fields",
    )
    _require_hash(payload.get("dataset_version"), "dataset_version")
    _require(type(payload.get("accepted_logical")) is int and payload["accepted_logical"] >= 0, "accepted_logical")
    _require(type(payload.get("clue_eligible_base_questions")) is int and 0 <= payload["clue_eligible_base_questions"] <= payload["accepted_logical"], "clue_eligible_base_questions")
    _validate_clue_coverage(payload)
    _require(
        type(payload.get("accepted_distinct_fact_bases")) is int,
        "accepted_distinct_fact_bases",
    )
    _require(
        type(payload.get("language_variants")) is int and payload["language_variants"] >= 0,
        "language_variants",
    )
    _require(isinstance(payload.get("accepted_by_type"), dict), "accepted_by_type")
    _require(isinstance(payload.get("accepted_by_template"), dict), "accepted_by_template")
    _require(isinstance(payload.get("accepted_by_predicate"), dict), "accepted_by_predicate")
    _require(isinstance(payload.get("rejected_by_reason"), dict), "rejected_by_reason")
    _require(
        set(payload["accepted_by_type"]) == QUESTION_TYPES
        and all(
            type(value) is int and value >= 0
            for value in payload["accepted_by_type"].values()
        ),
        "accepted_by_type values",
    )
    _require(
        sum(payload["accepted_by_type"].values()) == payload["accepted_logical"],
        "accepted_by_type",
    )
    _require(
        payload["accepted_by_template"] == payload["accepted_by_type"],
        "accepted_by_template",
    )
    _require(
        all(
            isinstance(key, str) and key and type(value) is int and value >= 0
            for key, value in payload["accepted_by_predicate"].items()
        ),
        "accepted_by_predicate",
    )
    _require(
        0 <= payload["accepted_distinct_fact_bases"] <= payload["accepted_logical"],
        "accepted_distinct_fact_bases",
    )
    _require(
        all(type(value) is int and value >= 0 for value in payload["rejected_by_reason"].values()),
        "rejected_by_reason counts",
    )
    variants = payload.get("variants_by_language")
    _require(
        isinstance(variants, dict)
        and set(variants) <= {"pt-BR", "en"}
        and all(type(value) is int and value >= 0 for value in variants.values())
        and sum(variants.values()) == payload["language_variants"],
        "variants_by_language",
    )
    play_mode_variants = payload.get("variants_by_play_mode")
    _require(
        isinstance(play_mode_variants, dict)
        and set(play_mode_variants) == {"assisted", "standard", "expert"}
        and all(value == payload["accepted_logical"] for value in play_mode_variants.values()),
        "variants_by_play_mode",
    )

def write_json_atomic(path: Path, payload: dict[str, Any], validator: Any) -> bytes:
    """Validate and atomically replace a JSON file with canonical bytes."""
    validator(payload)
    content = canonical_json(payload) + b"\n"
    path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(descriptor, "wb") as output:
            output.write(content)
            output.flush()
            os.fsync(output.fileno())
        os.replace(temporary, path)
        directory = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    except BaseException:
        with contextlib.suppress(FileNotFoundError):
            os.unlink(temporary)
        raise
    return content

def validate_question(question: Any) -> None:
    """Check one published question, wherever it is carried (session or catalog)."""
    _validate_question(question)

def _validate_question(question: Any) -> None:
    _require(isinstance(question, dict), "question")
    question_fields = set(question)
    _require(
        QUESTION_REQUIRED_FIELDS <= question_fields <= QUESTION_FIELDS,
        "question fields",
    )

    _validate_question_metadata(question)
    fact_base_ids = _validate_question_fact_bases(question)
    _validate_question_clues(question)

    _require(isinstance(question.get("prompt"), str) and question["prompt"], "prompt")

    option_ids = _validate_question_options(question)
    _require(question.get("answer_option_id") in option_ids, "answer_option_id")

    _require(isinstance(question.get("explanation"), str) and question["explanation"], "explanation")
    _require_date(question.get("reference_date"), "reference_date")

    _validate_question_evidence(question, fact_base_ids)

def _validate_question_metadata(question: dict[str, Any]) -> None:
    media = question.get("media")
    if media is not None:
        _require(isinstance(media, dict), "question.media")
        validate_licensed_media(media)
    _require_hash(question.get("id"), "question.id")
    _require_hash(question.get("logical_id"), "question.logical_id")
    _require_hash(question.get("base_logical_id"), "question.base_logical_id")
    _require_hash(question.get("semantic_id"), "question.semantic_id")
    _require(question.get("language") in {"pt-BR", "en"}, "question.language")
    _require(question.get("type") in QUESTION_TYPES, "question.type")
    _require(question.get("play_mode") in {"assisted", "standard", "expert"}, "play_mode")
    _require(question.get("challenge_rating") in {"easy", "medium", "hard"}, "challenge_rating")
    _require(type(question.get("base_points")) is int and question["base_points"] > 0, "base_points")
    _require(type(question.get("hint_cost")) is int and question["hint_cost"] >= 0, "hint_cost")
    _require(isinstance(question.get("theme"), str) and bool(question["theme"]), "theme")
    group_ids = question.get("group_ids")
    _require(
        isinstance(group_ids, list)
        and len(group_ids) == len(set(group_ids))
        and all(isinstance(group_id, str) and group_id for group_id in group_ids),
        "group_ids",
    )
    if "decades" in question:
        decades = question["decades"]
        _require(
            isinstance(decades, list)
            and decades == sorted(set(decades))
            and all(type(decade) is int and decade in {1990, 2000, 2010, 2020} for decade in decades),
            "decades",
        )
    relevance = question.get("group_relevance_score")
    _require(
        relevance is None or (type(relevance) is int and 0 <= relevance <= 10_000),
        "group_relevance_score",
    )

def _validate_question_fact_bases(question: dict[str, Any]) -> list[str]:
    fact_base_ids = question.get("fact_base_ids")
    _require(
        isinstance(fact_base_ids, list)
        and fact_base_ids
        and len(fact_base_ids) == len(set(fact_base_ids))
        and all(isinstance(fact_id, str) and fact_id for fact_id in fact_base_ids),
        "fact_base_ids",
    )
    return fact_base_ids

def _validate_question_clues(question: dict[str, Any]) -> None:
    clues = question.get("clues_available")
    _require(isinstance(clues, list), "clues_available")
    clue_ids: set[str] = set()
    for clue in clues:
        _validate_clue(clue)
        _require(clue["id"] not in clue_ids, "duplicate clue id")
        clue_ids.add(clue["id"])
    shown = question.get("clues_shown")
    _require(
        isinstance(shown, list)
        and len(shown) == len(set(shown))
        and set(shown) <= clue_ids,
        "clues_shown",
    )
    _require(
        question["play_mode"] == "assisted" or not shown,
        "only assisted clues are pre-shown",
    )
    _require(
        question["play_mode"] != "expert" or not clues,
        "expert mode has no clues",
    )

def _validate_question_options(question: dict[str, Any]) -> list[str]:
    options = question.get("options")
    _require(isinstance(options, list) and len(options) == 4, "options")
    _require(
        all(
            isinstance(option, dict)
            and set(option) == {"id", "label", "value", "value_type"}
            for option in options
        ),
        "option fields",
    )
    option_ids = [option.get("id") for option in options if isinstance(option, dict)]
    labels = [option.get("label") for option in options if isinstance(option, dict)]
    values = [option.get("value") for option in options if isinstance(option, dict)]
    value_types = [option.get("value_type") for option in options if isinstance(option, dict)]
    _require(len(option_ids) == 4 and len(set(option_ids)) == 4, "distinct option ids")
    _require(all(isinstance(option_id, str) for option_id in option_ids), "option ids")
    for option_id in option_ids:
        _require_hash(option_id, "option.id")
    _require(
        len(labels) == 4 and all(isinstance(label, str) and label for label in labels),
        "option labels",
    )
    _require(len(set(labels)) == 4, "distinct option labels")
    _require(
        len(values) == 4
        and all(isinstance(value, str) and value for value in values)
        and len(set(values)) == 4,
        "distinct option values",
    )
    _require(
        len(value_types) == 4
        and len(set(value_types)) == 1
        and value_types[0] in {
            "group", "person", "organization", "release", "time", "number"
        },
        "option value types",
    )
    return option_ids

def _validate_question_evidence(question: dict[str, Any], fact_base_ids: list[str]) -> None:
    evidence = question.get("evidence")
    _require(isinstance(evidence, list) and evidence, "evidence")
    evidenced_fact_ids: set[str] = set()
    for item in evidence:
        _require(isinstance(item, dict), "evidence item")
        keys = set(item)
        required = {
            "fact_base_id", "locator", "revision_id", "source_key", "source_url"
        }
        _require(
            required <= keys <= required | {"revision_timestamp"},
            "evidence fields",
        )
        fact_base_id = item.get("fact_base_id")
        _require(fact_base_id in fact_base_ids, "evidence.fact_base_id")
        evidenced_fact_ids.add(fact_base_id)
        source_url = item.get("source_url")
        _require(isinstance(source_url, str), "evidence.source_url")
        parsed = urlsplit(source_url)
        _require(parsed.scheme == "https" and bool(parsed.netloc), "evidence.source_url")
        _require(isinstance(item.get("locator"), str) and item["locator"], "evidence.locator")
        _require(isinstance(item.get("source_key"), str) and item["source_key"], "evidence.source_key")
        _require(
            type(item.get("revision_id")) is int and item["revision_id"] > 0,
            "evidence.revision_id",
        )
        if "revision_timestamp" in item:
            timestamp = item["revision_timestamp"]
            _require(
                isinstance(timestamp, str)
                and bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", timestamp)),
                "evidence.revision_timestamp",
            )
    _require(evidenced_fact_ids == set(fact_base_ids), "fact_base evidence coverage")

def _validate_clue(clue: Any) -> None:
    _require(isinstance(clue, dict), "clue")
    _require(set(clue) == {"evidence", "fact_base_ids", "id", "text", "type"}, "clue fields")
    _require_hash(clue.get("id"), "clue.id")
    _require(clue.get("type") == "decade", "clue.type")
    _require(isinstance(clue.get("text"), str) and clue["text"], "clue.text")
    fact_ids = clue.get("fact_base_ids")
    _require(
        isinstance(fact_ids, list) and fact_ids
        and len(fact_ids) == len(set(fact_ids))
        and all(isinstance(value, str) and value for value in fact_ids),
        "clue.fact_base_ids",
    )
    evidence = clue.get("evidence")
    _require(isinstance(evidence, list) and evidence, "clue.evidence")
    covered: set[str] = set()
    for item in evidence:
        _require(isinstance(item, dict), "clue evidence item")
        required = {"fact_base_id", "locator", "revision_id", "source_key", "source_url"}
        keys = set(item)
        _require(required <= keys <= required | {"revision_timestamp"}, "clue evidence fields")
        _require(item.get("fact_base_id") in fact_ids, "clue evidence fact")
        covered.add(item["fact_base_id"])
        parsed = urlsplit(item.get("source_url", ""))
        _require(parsed.scheme == "https" and bool(parsed.netloc), "clue evidence url")
        _require(isinstance(item.get("locator"), str) and item["locator"], "clue evidence locator")
        _require(isinstance(item.get("source_key"), str) and item["source_key"], "clue evidence source")
        _require(type(item.get("revision_id")) is int and item["revision_id"] > 0, "clue evidence revision")
        if "revision_timestamp" in item:
            timestamp = item["revision_timestamp"]
            _require(
                isinstance(timestamp, str)
                and bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z", timestamp)),
                "clue evidence revision_timestamp",
            )
    _require(covered == set(fact_ids), "clue evidence coverage")

def _validate_clue_coverage(report: dict[str, Any]) -> None:
    coverage = report.get("clue_coverage")
    _require(
        isinstance(coverage, dict)
        and set(coverage) == {"by_type", "questions", "unavailable_by_reason", "with_clue"},
        "clue_coverage",
    )
    by_type = coverage["by_type"]
    _require(
        isinstance(by_type, dict)
        and set(by_type) == QUESTION_TYPES
        and all(
            isinstance(item, dict)
            and set(item) == {"questions", "with_clue"}
            and type(item["questions"]) is int
            and type(item["with_clue"]) is int
            and 0 <= item["with_clue"] <= item["questions"]
            for item in by_type.values()
        ),
        "clue_coverage.by_type",
    )
    for question_type, item in by_type.items():
        _require(
            item["questions"] == report["accepted_by_type"].get(question_type),
            "clue_coverage.by_type questions",
        )
    reasons = coverage["unavailable_by_reason"]
    _require(
        isinstance(reasons, dict)
        and all(isinstance(key, str) and key and type(value) is int and value > 0
                for key, value in reasons.items()),
        "clue_coverage.unavailable_by_reason",
    )
    _require(
        coverage["questions"] == report["accepted_logical"]
        and coverage["with_clue"] == sum(item["with_clue"] for item in by_type.values())
        and coverage["with_clue"] == report["clue_eligible_base_questions"]
        and coverage["with_clue"] + sum(reasons.values()) == coverage["questions"],
        "clue_coverage totals",
    )

def validate_legacy_clues(session: dict[str, Any]) -> None:
    """Require every clue to cite only facts of its own question.

    A client released before related clues existed rejects the whole session
    that carries a clue outside this bound, and the manifest it reads names
    that session as soon as it is published. ``manifest-v2.json`` must
    therefore only list sessions that pass this check; sessions with related
    clues are listed in ``manifest-v3.json``, which those clients never read.
    """
    for question in session["questions"]:
        question_facts = set(question["fact_base_ids"])
        for clue in question["clues_available"]:
            _require(
                set(clue["fact_base_ids"]) <= question_facts,
                f"clue cites a fact outside its question ({question['id']})",
            )

def mode_neutral_question(
    question: dict[str, Any], standard_question: dict[str, Any]
) -> dict[str, Any]:
    """Return fields that must remain identical across play modes."""
    mode_fields = {
        "base_points", "clues_available", "clues_shown", "hint_cost", "id", "play_mode"
    }
    neutral = {key: value for key, value in question.items() if key not in mode_fields}
    if question.get("play_mode") == "assisted":
        standard_labels = {
            (option.get("id"), option.get("value"), option.get("value_type")): option.get("label")
            for option in standard_question.get("options", [])
        }
        neutral["options"] = [
            _mode_neutral_option(option, standard_labels)
            for option in question["options"]
        ]
    return neutral

def _mode_neutral_option(
    option: dict[str, Any],
    standard_labels: dict[tuple[Any, Any, Any], Any],
) -> dict[str, Any]:
    if option.get("value_type") != "person":
        return option
    key = (option.get("id"), option.get("value"), option.get("value_type"))
    standard_label = standard_labels.get(key)
    assisted_label = option.get("label")
    if not isinstance(standard_label, str) or not isinstance(assisted_label, str):
        return option
    if assisted_label == standard_label or (
        assisted_label.startswith(f"{standard_label} (")
        and assisted_label.endswith(")")
    ):
        return {**option, "label": standard_label}
    return option

def _require(condition: bool, field: str) -> None:
    if not condition:
        raise ValueError(f"invalid quiz JSON field: {field}")

def _require_hash(value: Any, field: str) -> None:
    _require(
        isinstance(value, str)
        and len(value) == 64
        and all(character in "0123456789abcdef" for character in value),
        field,
    )

def _require_date(value: Any, field: str) -> None:
    _require(isinstance(value, str), field)
    try:
        date.fromisoformat(value)
    except ValueError as exc:
        raise ValueError(f"invalid quiz JSON field: {field}") from exc
