import json
import re
import sqlite3
import tempfile
import unittest
import unicodedata
from datetime import date
from pathlib import Path
from unittest.mock import patch

from kpop_scraping.quiz_session import create_session
from kpop_scraping import quiz_rendering
from kpop_scraping.quiz_generator import (
    InsufficientQuestionsError,
    QuizConfig,

    generate_dataset,
    generate_dataset_pair,
)
from kpop_scraping.quiz_cli import main as quiz_main
from kpop_scraping.quiz_models import Entity
from kpop_scraping.quiz_drafts import _group_mentions_person
from kpop_scraping.group_relevance_scoring import ASSISTED_MIN_SCORE, EXPERT_MAX_SCORE
from kpop_scraping.release_quiz_drafts import _release_ids_mentioning_groups
from kpop_scraping.quiz_schema import validate_dataset, write_json_atomic


class QuizGeneratorTest(unittest.TestCase):
    def setUp(self):
        self.connection = build_quiz_database()

    def tearDown(self):
        self.connection.close()

    def test_paired_banks_match_separate_serializations_from_one_snapshot(self):
        separate = [generate_dataset(self.connection, related_clues=mode) for mode in (False, True)]
        from kpop_scraping.quiz_generator import _build_drafts
        with patch("kpop_scraping.quiz_generator._build_drafts", wraps=_build_drafts) as build:
            paired = generate_dataset_pair(self.connection)
        build.assert_called_once()
        self.assertEqual(json.dumps(separate), json.dumps(paired))
        plain_questions = paired[0][0]["questions"]
        enriched_questions = paired[1][0]["questions"]
        matching_variants = [
            question for question in enriched_questions
            if question["logical_id"] == enriched_questions[0]["logical_id"]
        ]
        self.assertEqual({question["language"] for question in matching_variants}, {"en", "pt-BR"})
        for question in matching_variants:
            self.assertIs(question["decades"], enriched_questions[0]["decades"])
        self.assertIsNot(plain_questions[0]["decades"], enriched_questions[0]["decades"])

    def test_paired_banks_match_with_rejections_and_a_changed_snapshot(self):
        def assert_pair_matches() -> tuple:
            def reject_one_group(draft, options, entities):
                if draft.question_type == "formation_year" and draft.group_ids == rejected_group:
                    raise ValueError("echo")

            with patch(
                "kpop_scraping.quiz_rendering._assert_options_do_not_echo_prompt",
                side_effect=reject_one_group,
            ):
                separate = [
                    generate_dataset(self.connection, related_clues=mode)
                    for mode in (False, True)
                ]
                paired = generate_dataset_pair(self.connection)
            self.assertEqual(json.dumps(separate), json.dumps(paired))
            self.assertEqual(paired[1][1]["rejected_by_reason"]["option_label_echoes_prompt"], 1)
            return paired

        dataset, _ = generate_dataset(self.connection)
        rejected_group = tuple(next(
            question["group_ids"]
            for question in dataset["questions"]
            if question["type"] == "formation_year"
        ))
        first = assert_pair_matches()

        def containers(payload) -> set[int]:
            found, pending = set(), [payload]
            while pending:
                value = pending.pop()
                if isinstance(value, (dict, list)):
                    found.add(id(value))
                    pending.extend(value.values() if isinstance(value, dict) else value)
            return found

        self.assertEqual(
            containers(first[0][0]["questions"]) & containers(first[1][0]["questions"]), set()
        )
        self.connection.execute(
            "DELETE FROM fact_evidence WHERE fact_id IN "
            "(SELECT f.id FROM facts f JOIN entities e ON e.id = f.subject_entity_id "
            "WHERE f.predicate = 'formed_on' AND e.wikidata_id != ? LIMIT 3)",
            rejected_group,
        )
        second = assert_pair_matches()
        self.assertNotEqual(first[1][0]["questions"], second[1][0]["questions"])

    def test_paired_banks_reject_only_the_draft_whose_related_clue_fails(self):
        def fail_one_draft(draft, language, question, dated_facts, entities):
            if draft.key == failing_keys[0]:
                raise ValueError("clue")
            return related_clues(draft, language, question, dated_facts, entities)

        related_clues = quiz_rendering._related_decade_clues
        with patch.object(
            quiz_rendering, "_related_decade_clues", wraps=related_clues
        ) as observed:
            generate_dataset(self.connection, related_clues=True)
        failing_keys = [observed.call_args_list[0].args[0].key]

        with patch.object(quiz_rendering, "_related_decade_clues", side_effect=fail_one_draft):
            separate = [
                generate_dataset(self.connection, related_clues=mode) for mode in (False, True)
            ]
            paired = generate_dataset_pair(self.connection)

        self.assertEqual(json.dumps(separate), json.dumps(paired))
        self.assertEqual(
            paired[1][1]["accepted_logical"], paired[0][1]["accepted_logical"] - 1
        )

    def test_relevance_snapshot_is_loaded_once_per_dataset(self):
        with patch(
            "kpop_scraping.quiz_generator._load_group_relevance",
            return_value={},
        ) as load_relevance:
            generate_dataset(self.connection)
        load_relevance.assert_called_once_with(self.connection)

    def test_default_dataset_keeps_every_clue_inside_its_questions_facts(self):
        # The invariant a client released before related clues enforces.
        dataset, report = generate_dataset(self.connection, date(2026, 9, 13))
        for question in dataset["questions"]:
            for clue in question["clues_available"]:
                self.assertLessEqual(set(clue["fact_base_ids"]), set(question["fact_base_ids"]))
        self.assertIn("related_clues_not_enabled", report["clue_coverage"]["unavailable_by_reason"])

    def test_related_clues_only_appear_when_enabled(self):
        enabled, _ = generate_dataset(self.connection, date(2026, 9, 13), related_clues=True)
        default, _ = generate_dataset(self.connection, date(2026, 9, 13))
        outside = [
            clue for question in enabled["questions"] for clue in question["clues_available"]
            if not set(clue["fact_base_ids"]) <= set(question["fact_base_ids"])
        ]
        self.assertFalse(outside)
        self.assertTrue(any(q["clues_available"] for q in enabled["questions"]
                            if q["type"] == "release_for_group"))
        self.assertEqual(len(enabled["questions"]), len(default["questions"]))

    def test_generates_supported_types_with_four_distinct_typed_options(self):
        dataset, report = generate_dataset(self.connection, date(2026, 9, 13))
        self.assertEqual(
            {question["type"] for question in dataset["questions"]},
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
            },
        )
        self.assertEqual(report["accepted_logical"], dataset["logical_question_count"])
        self.assertEqual(report["language_variants"], 6 * report["accepted_logical"])
        self.assertEqual(report["accepted_by_template"], report["accepted_by_type"])
        self.assertEqual(
            sum(report["accepted_by_predicate"].values()),
            report["accepted_logical"],
        )
        for question in dataset["questions"]:
            self.assertEqual(len(question["options"]), 4)
            self.assertEqual(len({item["id"] for item in question["options"]}), 4)
            self.assertEqual(len({item["label"] for item in question["options"]}), 4)
            kinds = {item["value_type"] for item in question["options"]}
            self.assertEqual(len(kinds), 1)
            self.assertIn(question["answer_option_id"], {item["id"] for item in question["options"]})
            self.assertTrue(question["evidence"])
            self.assertEqual(
                {item["fact_base_id"] for item in question["evidence"]},
                set(question["fact_base_ids"]),
            )
            self.assertTrue(all(item["source_url"].startswith("https://") for item in question["evidence"]))

    def test_people_and_groups_use_one_canonical_name_in_both_languages(self):
        group_id = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QG1'"
        ).fetchone()[0]
        person_id = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QP1'"
        ).fetchone()[0]
        self.connection.executemany(
            "INSERT INTO entity_aliases(entity_id, language, name, alias_type) VALUES (?, ?, ?, 'label')",
            [
                (group_id, "pt", "Nome antigo do grupo"),
                (group_id, "en", "Current group name"),
                (person_id, "pt", "Romanização A"),
                (person_id, "en", "Romanization B"),
            ],
        )
        self.connection.commit()

        dataset, _report = generate_dataset(self.connection)
        labels: dict[tuple[str, str], str] = {}
        for question in dataset["questions"]:
            for option in question["options"]:
                if option["value"] in {"QG1", "QP1"}:
                    labels[(question["language"], option["value"])] = option["label"]
        self.assertEqual(labels[("pt-BR", "QG1")], labels[("en", "QG1")])
        self.assertEqual(labels[("pt-BR", "QP1")], labels[("en", "QP1")])

    def test_assisted_mode_labels_people_only_when_prompt_names_no_entity(self):
        dataset, _report = generate_dataset(self.connection)
        member_questions = [
            question for question in dataset["questions"]
            if question["language"] == "en"
            and question["type"] == "member_for_group"
            and question["group_ids"] == ["QG1"]
        ]
        self.assertEqual({question["play_mode"] for question in member_questions}, {
            "assisted", "standard", "expert"
        })
        labels_by_mode = {
            question["play_mode"]: next(
                option["label"] for option in question["options"]
                if option["value"] == "QP1"
            )
            for question in member_questions
        }
        # The prompt names the group, so a group label would give the answer away.
        self.assertEqual(labels_by_mode["assisted"], "Person 1")
        self.assertEqual(labels_by_mode["standard"], "Person 1")
        self.assertEqual(labels_by_mode["expert"], "Person 1")
        comparison_labels = {
            option["label"]
            for question in dataset["questions"]
            if question["language"] == "en"
            and question["play_mode"] == "assisted"
            and question["type"] == "chronological_comparison"
            for option in question["options"]
            if option["value_type"] == "person"
        }
        # Where the prompt names no entity, the group label still helps.
        self.assertTrue(comparison_labels)
        self.assertTrue(all(label.endswith(")") for label in comparison_labels))

    def test_person_prompts_name_the_persons_groups(self):
        # Regression: "How old was Hyunjin on ...?" did not say whether it
        # asked about Hyunjin of Stray Kids or of LOONA, and both ages were
        # options. Age and birth prompts carry the sourced groups.
        dataset, _report = generate_dataset(self.connection, date(2026, 9, 13))
        prompts = {
            (question["language"], question["type"]): question["prompt"]
            for question in dataset["questions"]
            if question["type"] in {"age_on_date", "birth_date_or_place"}
            and question["evidence"][0]["fact_base_id"] == "born-1"
        }
        self.assertEqual(prompts[("en", "age_on_date")], "How old was Person 1 (Group 1) on 13 September 2026?")
        self.assertEqual(prompts[("pt-BR", "age_on_date")], "Quantos anos Person 1 (Group 1) tinha em 13 de setembro de 2026?")
        self.assertEqual(prompts[("en", "birth_date_or_place")], "When was Person 1 (Group 1) born?")
        self.assertEqual(prompts[("pt-BR", "birth_date_or_place")], "Em que data Person 1 (Group 1) nasceu?")

    def _person_one_questions(self, dataset):
        return [
            question for question in dataset["questions"]
            if question["type"] in {"age_on_date", "birth_date_or_place"}
            and question["fact_base_ids"][0] == "born-1"
        ]

    def test_person_prompts_cite_the_memberships_they_name(self):
        # The "(Group 1)" suffix states a membership, so the question cites
        # both sides of it after the birth fact. Clues keep to the birth fact.
        dataset, _report = generate_dataset(self.connection, date(2026, 9, 13))
        questions = self._person_one_questions(dataset)
        self.assertEqual(len(questions), 2 * 2 * 3)
        for question in questions:
            self.assertEqual(question["fact_base_ids"], ["born-1", "has-1", "member-1"])
            self.assertEqual(
                [item["fact_base_id"] for item in question["evidence"]],
                ["born-1", "has-1", "member-1"],
            )
            for clue in question["clues_available"]:
                self.assertEqual(clue["fact_base_ids"], ["born-1"])
        explanations = {
            (question["language"], question["type"]): question["explanation"]
            for question in questions
        }
        self.assertEqual(
            explanations[("en", "age_on_date")],
            "Person 1 (Group 1) was born on 11 January 1991 and was 35 years old on 13 September 2026.",
        )
        self.assertEqual(
            explanations[("pt-BR", "birth_date_or_place")],
            "A fonte registra o nascimento de Person 1 (Group 1) em 11 de janeiro de 1991.",
        )

    def test_person_prompts_keep_the_semantic_id_of_the_birth_fact(self):
        # Citing the groups must not make the same birth fact a new question.
        dataset, _report = generate_dataset(self.connection, date(2026, 9, 13))
        before = {question["id"]: question["semantic_id"] for question in self._person_one_questions(dataset)}
        self.connection.execute(
            "UPDATE facts SET status='rejected', status_reason='test' "
            "WHERE statement_id IN ('has-1', 'member-1')"
        )
        self.connection.commit()
        dataset, _report = generate_dataset(self.connection, date(2026, 9, 13))
        after = {question["id"]: question["semantic_id"] for question in self._person_one_questions(dataset)}
        self.assertEqual(after, before)

    def test_person_prompts_without_an_accepted_membership_name_no_group(self):
        # One side of the pair is not enough: a membership needs both.
        self.connection.execute(
            "UPDATE facts SET status='rejected', status_reason='test' WHERE statement_id='member-1'"
        )
        self.connection.commit()
        dataset, _report = generate_dataset(self.connection, date(2026, 9, 13))
        questions = self._person_one_questions(dataset)
        self.assertEqual(len(questions), 2 * 2 * 3)
        prompts = {(question["language"], question["type"]): question["prompt"] for question in questions}
        self.assertEqual(prompts[("en", "age_on_date")], "How old was Person 1 on 13 September 2026?")
        self.assertEqual(prompts[("pt-BR", "birth_date_or_place")], "Em que data Person 1 nasceu?")
        for question in questions:
            self.assertNotIn("(", question["explanation"])
            self.assertEqual(question["fact_base_ids"], ["born-1"])
            self.assertEqual([item["fact_base_id"] for item in question["evidence"]], ["born-1"])
            self.assertEqual(question["group_ids"], [])

    def test_person_prompts_join_several_groups_in_qid_order(self):
        # "Alpha" sorts before "Group 1" by name, but QG2 comes after QG1.
        self.connection.execute("UPDATE entities SET canonical_name='Alpha' WHERE wikidata_id='QG2'")
        self.connection.execute("UPDATE entity_aliases SET name='Alpha' WHERE name='Group 2'")
        self._add_membership("QG2", "QP1", "second", "2021-01-01", "2022-01-01")
        self.connection.commit()
        dataset, _report = generate_dataset(self.connection, date(2026, 9, 13))
        questions = self._person_one_questions(dataset)
        prompts = {(question["language"], question["type"]): question["prompt"] for question in questions}
        self.assertEqual(prompts[("en", "birth_date_or_place")], "When was Person 1 (Group 1 · Alpha) born?")
        self.assertEqual(
            prompts[("pt-BR", "age_on_date")],
            "Quantos anos Person 1 (Group 1 · Alpha) tinha em 13 de setembro de 2026?",
        )
        for question in questions:
            self.assertIn("Person 1 (Group 1 · Alpha)", question["explanation"])
            self.assertEqual(question["group_ids"], ["QG1", "QG2"])
            self.assertEqual(
                question["fact_base_ids"],
                ["born-1", "has-1", "member-1", "has-second", "member-second"],
            )
            self.assertEqual(
                {item["fact_base_id"] for item in question["evidence"]},
                set(question["fact_base_ids"]),
            )

    def test_member_at_date_options_carry_no_group_labels(self):
        self._set_membership_interval("1", "2010-01-01", "2012-01-01")
        self._add_membership("QG1", "QP2", "late", "2018-01-01", "2020-01-01")
        for index in range(5, 8):
            self.connection.execute(
                "UPDATE facts SET status='rejected', status_reason='test_pool' "
                "WHERE statement_id IN (?, ?, ?)",
                (f"born-{index}", f"has-{index}", f"member-{index}"),
            )
        self.connection.commit()

        dataset, _report = generate_dataset(self.connection)
        dated = [
            question for question in dataset["questions"]
            if question["language"] == "en"
            and question["play_mode"] == "assisted"
            and question["type"] == "member_at_date"
        ]
        self.assertTrue(dated)
        for question in dated:
            for option in question["options"]:
                self.assertNotIn("(", option["label"])
                self.assertNotIn("Group", option["label"])

    def test_option_labels_never_echo_the_entity_named_in_the_prompt(self):
        dataset, _report = generate_dataset(self.connection)
        echoes = []
        named_types = set()
        for question in dataset["questions"]:
            if question["type"] not in _NAMED_PROMPT_TYPES:
                continue
            named = _entity_named_in_prompt(question)
            self.assertIsNotNone(
                named, f"no prompt pattern matched: {question['prompt']}"
            )
            named_types.add(question["type"])
            echoes.extend(
                (question["type"], question["prompt"], option["label"])
                for option in question["options"]
                if _label_mentions(option["label"], named)
            )
        self.assertEqual(echoes, [])
        self.assertEqual(named_types, _NAMED_PROMPT_TYPES)

    def test_rendering_rejects_option_labels_that_echo_the_prompt_subject(self):
        from kpop_scraping.quiz_rendering import _assert_options_do_not_echo_prompt
        from kpop_scraping.quiz_models import Draft

        group = Entity("QG1", "group", "WJSN", {"pt-BR": "WJSN", "en": "WJSN"})
        member = Entity("QP1", "person", "Luda", {"pt-BR": "Luda", "en": "Luda"})
        draft = Draft(
            ("member_for_group", "QG1", "QP1"),
            "member_for_group", "members", "medium", ("QG1",),
            ("QP1", "person"),
            (("QP1", "person"), ("QP2", "person"), ("QP3", "person"), ("QP4", "person")),
            {"group_id": "QG1"}, (), ("st-1",),
        )
        leaking = [{"label": "Luda (WJSN)"}, {"label": "Person 2"}]
        with self.assertRaises(ValueError):
            _assert_options_do_not_echo_prompt(
                draft, leaking, {"QG1": group, "QP1": member}
            )
        clean = [{"label": "Luda"}, {"label": "Person 2"}]
        _assert_options_do_not_echo_prompt(
            draft, clean, {"QG1": group, "QP1": member}
        )

    def test_prompt_named_entity_map_matches_templates(self):
        from kpop_scraping.quiz_templates import TEMPLATES
        from kpop_scraping.quiz_rendering import _PROMPT_NAMED_ENTITY_KEYS

        placeholder_keys = {
            "person": "person_id",
            "group": "group_id",
            "release": "release_id",
            "release_description": "release_id",
            "record_label": "record_label_id",
        }
        non_entity_placeholders = {"date", "answer", "comparison", "born_on"}
        derived = {}
        for question_type, translations in TEMPLATES.items():
            prompt_fields = [
                field for field in translations["en"] if field.endswith("prompt")
            ]
            named = set()
            for language in ("pt-BR", "en"):
                for field in prompt_fields:
                    placeholders = set(
                        re.findall(r"\{(\w+)\}", translations[language][field])
                    )
                    unknown = (
                        placeholders - set(placeholder_keys) - non_entity_placeholders
                    )
                    self.assertFalse(
                        unknown,
                        f"unclassified placeholders in {question_type}/{language}/{field}: {unknown}",
                    )
                    named |= placeholders - non_entity_placeholders
            if named:
                self.assertEqual(
                    len(named), 1,
                    f"{question_type} names several entities: {sorted(named)}",
                )
                derived[question_type] = placeholder_keys[next(iter(named))]
        # Every type whose prompt names one entity maps to that entity's key.
        for question_type, named_key in derived.items():
            self.assertEqual(
                _PROMPT_NAMED_ENTITY_KEYS.get(question_type), named_key
            )
        # Types whose prompt names no entity stay out of the map.
        self.assertEqual(set(_PROMPT_NAMED_ENTITY_KEYS), set(derived))

    def test_mode_neutral_question_keeps_the_person_name(self):
        from kpop_scraping.quiz_schema import mode_neutral_question

        option = {"id": "o", "label": "A (B)", "value": "QP1", "value_type": "person"}
        standard = {
            "play_mode": "standard", "base_points": 100, "hint_cost": 15,
            "clues_available": [], "clues_shown": [], "options": [option],
        }
        assisted = {
            **standard, "play_mode": "assisted", "base_points": 70, "hint_cost": 0,
            "options": [{**option, "label": "A (B) (Group 1)"}],
        }
        renamed = {
            **assisted,
            "options": [{**option, "label": "Other (Group 1)"}],
        }
        unlabeled = {
            **assisted,
            "options": [option],
        }
        self.assertEqual(
            mode_neutral_question(assisted, standard)["options"][0]["label"], "A (B)"
        )
        self.assertEqual(
            mode_neutral_question(unlabeled, standard)["options"][0]["label"], "A (B)"
        )
        self.assertEqual(
            mode_neutral_question(assisted, standard),
            mode_neutral_question(standard, standard),
        )
        self.assertNotEqual(
            mode_neutral_question(renamed, standard),
            mode_neutral_question(standard, standard),
        )

    def _set_membership_interval(self, index: str, start: str, end: str) -> None:
        self.connection.execute(
            "UPDATE facts SET valid_from=?, valid_from_precision=11, valid_to=?, "
            "valid_to_precision=11, quality_flags_json='[]' "
            "WHERE statement_id IN (?, ?)",
            (start, end, f"has-{index}", f"member-{index}"),
        )

    def _add_membership(
        self, group_qid: str, person_qid: str, suffix: str, start: str, end: str
    ) -> None:
        group = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id=?", (group_qid,)
        ).fetchone()[0]
        person = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id=?", (person_qid,)
        ).fetchone()[0]
        for statement_id, subject, value, predicate in (
            (f"has-{suffix}", group, person, "has_member"),
            (f"member-{suffix}", person, group, "member_of"),
        ):
            value_qid = person_qid if predicate == "has_member" else group_qid
            cursor = self.connection.execute(
                """
                INSERT INTO facts(
                    statement_id, subject_entity_id, predicate, property_id, rank,
                    value_wikidata_id, value_entity_id, value_time, value_precision,
                    valid_from, valid_from_precision, valid_to, valid_to_precision,
                    qualifiers_json, references_json, status, status_reason,
                    quality_flags_json, extractor_version
                ) VALUES (?, ?, ?, 'PTEST', 'normal', ?, ?, NULL, NULL, ?, 11, ?, 11,
                    '{}', '[]', 'accepted', NULL, '[]', 'fixture-v1')
                """,
                (statement_id, subject, predicate, value_qid, value, start, end),
            )
            self.connection.execute(
                """
                INSERT INTO fact_evidence(
                    fact_id, evidence_type, source_key, locator, reference_hash,
                    wikidata_snapshot_id
                ) VALUES (?, 'wikidata_reference', 'domain:example.com', ?, 'ref', 1)
                """,
                (cursor.lastrowid, f"claims/PTEST/{statement_id}/references/ref"),
            )

    def test_editorial_copy_exposes_comparison_values_without_pipeline_language(self):
        dataset, _report = generate_dataset(self.connection)
        forbidden = ("afirmação citada", "cited statement")
        for question in dataset["questions"]:
            copy = f"{question['prompt']} {question['explanation']}".lower()
            self.assertTrue(all(phrase not in copy for phrase in forbidden))
            if question["type"] == "chronological_comparison":
                for option in question["options"]:
                    label = option["label"]
                    if question["play_mode"] == "assisted" and option["value_type"] == "person":
                        label = label.rpartition(" (")[0]
                    self.assertIn(label, question["explanation"])
                self.assertEqual(question["explanation"].count("("), 4)

    def test_full_dates_are_localized_in_prose(self):
        dataset, _report = generate_dataset(self.connection)
        age_questions = [
            question for question in dataset["questions"]
            if question["type"] == "age_on_date"
        ]
        self.assertTrue(any("13 de setembro de 2026" in q["prompt"] for q in age_questions))
        self.assertTrue(any("13 September 2026" in q["prompt"] for q in age_questions))

    def test_relation_distractors_are_not_other_valid_answers(self):
        dataset, _report = generate_dataset(self.connection)
        member_ids_by_group = {
            f"QG{index}": {f"QP{index}"} for index in range(1, 8)
        }
        for question in dataset["questions"]:
            if question["language"] != "en":
                continue
            if question["type"] == "member_for_group":
                group_id = question["group_ids"][0]
                answer = next(
                    item["value"] for item in question["options"]
                    if item["id"] == question["answer_option_id"]
                )
                distractors = {
                    item["value"] for item in question["options"]
                    if item["value"] != answer
                }
                self.assertTrue(distractors.isdisjoint(member_ids_by_group[group_id]))

    def test_release_questions_preserve_provenance_and_exclude_valid_answers(self):
        dataset, report = generate_dataset(self.connection)
        english = [
            question for question in dataset["questions"]
            if question["language"] == "en" and question["play_mode"] == "standard"
        ]
        release_for_group = [question for question in english if question["type"] == "release_for_group"]
        group_for_release = [question for question in english if question["type"] == "group_for_release"]
        release_year = [question for question in english if question["type"] == "release_year"]
        earliest = [question for question in english if question["type"] == "earliest_release"]
        self.assertEqual(len(release_for_group), 8)
        self.assertEqual(len(group_for_release), 8)
        self.assertEqual(len(release_year), 8)
        self.assertEqual(len(earliest), 5)
        self.assertEqual(report["accepted_by_predicate"]["performed_by"], 16)
        self.assertEqual(report["accepted_by_predicate"]["released_on"], 13)
        for question in earliest:
            self.assertEqual(len(question["fact_base_ids"]), 4)
            for option in question["options"]:
                self.assertIn(option["label"], question["explanation"])
        group_one = next(
            question for question in release_for_group if "Group 1" in question["prompt"]
        )
        option_values = {option["value"] for option in group_one["options"]}
        self.assertEqual(option_values & {"QR1"}, {"QR1"})

    def test_questions_use_common_language_and_keep_relation_cautious(self):
        from kpop_scraping.quiz_templates import TEMPLATES
        for translations in TEMPLATES.values():
            for fields in translations.values():
                for text in fields.values():
                    for jargon in ("vínculo documentado", "documented connection", "documented link", "documented tie"):
                        self.assertNotIn(jargon, text)
        dataset, _ = generate_dataset(self.connection)
        for question in dataset["questions"]:
            if question["type"] in {"member_for_group", "group_for_member"}:
                self.assertIn("ligado" if question["language"] == "pt-BR" else "linked", question["prompt"])
                self.assertNotIn("member", question["prompt"])
            self.assertTrue(question["evidence"])
            for evidence in question["evidence"]:
                self.assertTrue(evidence["locator"])
                self.assertIn(f"oldid={evidence['revision_id']}", evidence["source_url"])

    def test_release_type_year_and_provenance_follow_database(self):
        self.connection.executescript("""
            CREATE TABLE wikidata_type_checks(id, wikidata_id, external_revision_id, instance_of_json);
            INSERT INTO wikidata_type_checks VALUES (1, 'QR2', 456789, '["Q134556"]');
            UPDATE entities SET entity_type='release' WHERE wikidata_id IN ('QR2', 'QR3', 'QR4');
            UPDATE entities SET canonical_name='Neutral title' WHERE wikidata_id='QR3';
            UPDATE entity_aliases SET name='Neutral title' WHERE entity_id=(SELECT id FROM entities WHERE wikidata_id='QR3');
            DELETE FROM facts WHERE statement_id='released-4';
        """)
        dataset, _ = generate_dataset(self.connection)
        seen = set()
        for question in dataset["questions"]:
            if question["type"] != "group_for_release":
                continue
            pt = question["language"] == "pt-BR"
            for qid, title, kind, year in (
                ('QR1', 'Release 1', 'álbum' if pt else 'album', '2008'),
                ('QR2', 'Release 2', 'single', '2009'),
                ('QR3', 'Neutral title', None, '2012'),
                ('QR4', 'Release 4', None, None),
            ):
                if title not in question["prompt"]:
                    continue
                seen.add((qid, question["language"]))
                if kind:
                    self.assertIn(f"{'lançou o' if pt else 'released the'} {kind} {title}", question["prompt"])
                    self.assertIn(f"{kind} {title}", question["explanation"])
                else:
                    self.assertIn(f"{'lançou' if pt else 'released'} {title}", question["prompt"])
                    for term in ('álbum', 'album', 'single'):
                        self.assertNotIn(term, question["explanation"])
                if year:
                    self.assertIn(year, question["explanation"])
                    self.assertIn(f"released-{qid[2:]}", question["fact_base_ids"])
                if qid == 'QR2':
                    self.assertTrue(any(e['revision_id'] == 456789 and e['locator'] == 'claims.P31' for e in question['evidence']))
                self.assertTrue(any(e['revision_id'] == 987654 and e['locator'] for e in question['evidence']))
        self.assertEqual(len(seen), 8)

    def test_release_explanations_include_known_type_and_year_in_both_languages(self):
        dataset, _ = generate_dataset(self.connection)
        seen = set()
        for question in dataset["questions"]:
            if question["type"] not in {"release_for_group", "release_year", "earliest_release"}:
                continue
            seen.add((question["type"], question["language"]))
            kind = "álbum" if question["language"] == "pt-BR" else "album"
            self.assertIn(kind, question["explanation"])
            self.assertRegex(question["explanation"], r"20[0-9]{2}")
        self.assertEqual(len(seen), 6)

    def test_generic_and_conflicting_classes_do_not_claim_a_release_type(self):
        self.connection.executescript("""
            CREATE TABLE wikidata_type_checks(id, wikidata_id, external_revision_id, instance_of_json);
            INSERT INTO wikidata_type_checks VALUES (1, 'QR1', 456789, '["Q169930"]');
            INSERT INTO wikidata_type_checks VALUES (2, 'QR2', 456789, '["Q134556", "Q482994"]');
        """)
        dataset, _ = generate_dataset(self.connection)
        questions = [q for q in dataset["questions"] if q["type"] == "group_for_release"
                     and any(title in q["prompt"] for title in ("Release 1", "Release 2"))]
        self.assertEqual(len(questions), 12)
        for question in questions:
            for term in ("álbum", "album", "single"):
                self.assertNotIn(term, question["prompt"])
                self.assertNotIn(term, question["explanation"])

    def test_release_with_two_performers_has_no_single_answer_group_question(self):
        release_id = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QR1'"
        ).fetchone()[0]
        group_id = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QG2'"
        ).fetchone()[0]
        cursor = self.connection.execute(
            """INSERT INTO facts(
                statement_id,subject_entity_id,predicate,property_id,rank,
                value_wikidata_id,value_entity_id,qualifiers_json,references_json,
                status,quality_flags_json,extractor_version
            ) VALUES ('performer-joint',?,'performed_by','P175','normal','QG2',?,
                      '{}','[]','accepted','[]','fixture-v1')""",
            (release_id, group_id),
        )
        self.connection.execute(
            "INSERT INTO fact_evidence(fact_id,evidence_type,source_key,locator,reference_hash,wikidata_snapshot_id) VALUES (?,'wikidata_reference','domain:example.com','claims/P175/joint','ref',1)",
            (cursor.lastrowid,),
        )
        self.connection.commit()
        dataset, report = generate_dataset(self.connection)
        questions = [
            question for question in dataset["questions"]
            if question["language"] == "en"
            and question["play_mode"] == "standard"
            and question["type"] == "group_for_release"
            and "Release 1" in question["prompt"]
        ]
        self.assertEqual(questions, [])
        self.assertEqual(report["rejected_by_reason"]["release_has_multiple_performers"], 1)
        release_questions = [
            question for question in dataset["questions"]
            if question["language"] == "en"
            and question["play_mode"] == "standard"
            and question["type"] == "release_for_group"
            and any(option["value"] == "QR1" for option in question["options"])
            and next(
                option["value"] for option in question["options"]
                if option["id"] == question["answer_option_id"]
            ) == "QR1"
        ]
        self.assertEqual(len(release_questions), 1)
        self.assertEqual(report["rejected_by_reason"]["release_answer_already_used"], 1)

    def test_release_title_collision_in_one_language_is_rejected(self):
        release_two = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QR2'"
        ).fetchone()[0]
        self.connection.execute(
            "INSERT INTO entity_aliases(entity_id,language,name,alias_type) VALUES (?,'en','Release  1','label')",
            (release_two,),
        )
        self.connection.commit()
        dataset, report = generate_dataset(self.connection)
        self.assertGreaterEqual(report["rejected_by_reason"]["release_title_not_unique"], 2)
        for question in dataset["questions"]:
            release_options = {
                option["value"] for option in question["options"]
                if option["value_type"] == "release"
            }
            self.assertTrue(release_options.isdisjoint({"QR1", "QR2"}))

    def test_release_titles_that_reveal_known_group_names_are_rejected(self):
        group_one = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QG1'"
        ).fetchone()[0]
        release_one = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QR1'"
        ).fetchone()[0]
        self.connection.execute(
            "INSERT INTO entity_aliases(entity_id,language,name,alias_type) "
            "VALUES (?,'en','2NE1','alias')",
            (group_one,),
        )
        self.connection.execute(
            "INSERT INTO entity_aliases(entity_id,language,name,alias_type) "
            "VALUES (?,'en','2NE1 2nd Mini Album','label')",
            (release_one,),
        )
        self.connection.commit()

        dataset, report = generate_dataset(self.connection)

        self.assertGreaterEqual(
            report["rejected_by_reason"]["release_label_mentions_group"], 2
        )
        for question in dataset["questions"]:
            if question["type"] == "release_for_group":
                self.assertNotIn("QR1", {option["value"] for option in question["options"]})
            if question["type"] == "group_for_release":
                self.assertNotIn("2NE1", question["prompt"])

    def test_short_group_alias_does_not_match_inside_release_word(self):
        group_one = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QG1'"
        ).fetchone()[0]
        release_one = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QR1'"
        ).fetchone()[0]
        self.connection.execute(
            "INSERT INTO entity_aliases(entity_id,language,name,alias_type) "
            "VALUES (?,'en','It','alias')",
            (group_one,),
        )
        self.connection.execute(
            "INSERT INTO entity_aliases(entity_id,language,name,alias_type) "
            "VALUES (?,'en','With You','label')",
            (release_one,),
        )
        self.connection.commit()

        dataset, _report = generate_dataset(self.connection)

        self.assertTrue(any(
            question["type"] == "release_for_group"
            and any(option["value"] == "QR1" for option in question["options"])
            for question in dataset["questions"]
        ))

    def test_group_name_mentioning_member_is_rejected(self):
        group_one = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QG1'"
        ).fetchone()[0]
        self.connection.execute(
            "UPDATE entities SET canonical_name='Group Person 1' WHERE id=?",
            (group_one,),
        )
        self.connection.execute(
            "UPDATE entity_aliases SET name='Group Person 1' WHERE entity_id=?",
            (group_one,),
        )
        self.connection.commit()

        dataset, report = generate_dataset(self.connection)

        self.assertGreaterEqual(
            report["rejected_by_reason"]["group_label_mentions_member"], 1
        )
        for question in dataset["questions"]:
            if question["type"] == "group_for_member" and "Person 1" in question["prompt"]:
                self.assertNotIn("QG1", {option["value"] for option in question["options"]})
            if question["type"] == "member_for_group":
                self.assertNotIn("Group Person 1", question["prompt"])

    def test_group_alias_matching_member_label_is_rejected(self):
        # Rhythm Power lists Hangzoo as a group alias; the member option would
        # echo the prompt subject at render time and used to abort the day.
        group = Entity("QG", "group", "Rhythm Power", {"en": "Rhythm Power"}, ("Hangzoo", "Boi B"))
        person = Entity("QP", "person", "Hangzoo", {"en": "Hangzoo"}, ())
        other = Entity("QP2", "person", "Other Rapper", {"en": "Other Rapper"}, ())
        self.assertTrue(_group_mentions_person(group, person))
        self.assertFalse(_group_mentions_person(group, other))

    def test_group_alias_matching_member_is_rejected_in_dataset(self):
        group_one = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QG1'"
        ).fetchone()[0]
        self.connection.execute(
            "INSERT INTO entity_aliases(entity_id, language, name, alias_type) VALUES (?, 'en', 'Person 1', 'alias')",
            (group_one,),
        )
        self.connection.commit()

        dataset, report = generate_dataset(self.connection)

        self.assertGreaterEqual(
            report["rejected_by_reason"].get("group_label_mentions_member", 0)
            + report["rejected_by_reason"].get("option_label_echoes_prompt", 0),
            1,
        )
        for question in dataset["questions"]:
            if question["type"] == "member_for_group" and "Group 1" in question["prompt"]:
                self.assertNotIn("Person 1", {option["label"] for option in question["options"]})

    def test_short_canonical_group_name_is_not_ignored(self):
        release = Entity("QR", "release", "4L First Album", {}, ())
        group = Entity("QG", "group", "4L", {}, ())

        self.assertEqual(
            _release_ids_mentioning_groups((release,), (group,)),
            {"QR"},
        )

    def test_punctuated_group_name_matches_compact_release_label(self):
        release = Entity("QR", "release", "ACE First Album", {}, ())
        group = Entity("QG", "group", "A.C.E", {}, ())

        self.assertEqual(
            _release_ids_mentioning_groups((release,), (group,)),
            {"QR"},
        )

    def test_compact_group_name_matches_punctuated_release_label(self):
        release = Entity("QR", "release", "A CE First Album", {}, ())
        group = Entity("QG", "group", "ACE", {}, ())

        self.assertEqual(
            _release_ids_mentioning_groups((release,), (group,)),
            {"QR"},
        )

    def test_earliest_release_uses_one_canonical_fact_per_option(self):
        original = self.connection.execute(
            "SELECT * FROM facts WHERE statement_id='released-1'"
        ).fetchone()
        columns = [description[0] for description in self.connection.execute(
            "SELECT * FROM facts LIMIT 0"
        ).description]
        values = dict(zip(columns, original, strict=True))
        values.pop("id")
        values["statement_id"] = "released-1-duplicate"
        cursor = self.connection.execute(
            f"INSERT INTO facts({','.join(values)}) VALUES ({','.join('?' for _ in values)})",  # noqa: S608  # column names from facts schema; values bound
            tuple(values.values()),
        )
        self.connection.execute(
            "INSERT INTO fact_evidence(fact_id,evidence_type,source_key,locator,reference_hash,wikidata_snapshot_id) VALUES (?,'wikidata_reference','domain:example.com','claims/P577/duplicate','ref',1)",
            (cursor.lastrowid,),
        )
        self.connection.commit()
        dataset, report = generate_dataset(self.connection)
        earliest = [
            question for question in dataset["questions"]
            if question["language"] == "en" and question["type"] == "earliest_release"
        ]
        self.assertTrue(earliest)
        self.assertTrue(all(len(question["fact_base_ids"]) == 4 for question in earliest))
        self.assertEqual(report["rejected_by_reason"]["duplicate_release_date_facts_ignored"], 1)

    def test_group_distractors_are_not_another_accepted_group_for_person(self):
        person = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QP1'"
        ).fetchone()[0]
        group = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QG2'"
        ).fetchone()[0]
        self.connection.execute(
            "UPDATE facts SET value_entity_id=?, value_wikidata_id='QP1' "
            "WHERE statement_id='has-2'",
            (person,),
        )
        self.connection.execute(
            "UPDATE facts SET subject_entity_id=?, value_entity_id=?, "
            "value_wikidata_id='QG2' WHERE statement_id='member-2'",
            (person, group),
        )
        self.connection.commit()

        dataset, _report = generate_dataset(self.connection)
        valid_groups = {"QG1", "QG2"}
        questions = [
            question
            for question in dataset["questions"]
            if question["language"] == "en"
            and question["play_mode"] == "standard"
            and question["type"] == "group_for_member"
            and "Person 1" in question["prompt"]
        ]
        self.assertEqual(len(questions), 2)
        for question in questions:
            option_values = {option["value"] for option in question["options"]}
            self.assertEqual(len(option_values & valid_groups), 1)

    def test_member_at_date_distractors_exclude_other_current_members(self):
        person = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QP2'"
        ).fetchone()[0]
        group = self.connection.execute(
            "SELECT id FROM entities WHERE wikidata_id='QG1'"
        ).fetchone()[0]
        self.connection.execute(
            "UPDATE facts SET subject_entity_id=?, value_entity_id=?, "
            "value_wikidata_id='QP2', valid_from='2010-01-01', "
            "valid_from_precision=11, valid_to='2020-01-01', "
            "valid_to_precision=11, quality_flags_json='[]' "
            "WHERE statement_id='has-2'",
            (group, person),
        )
        self.connection.execute(
            "UPDATE facts SET subject_entity_id=?, value_entity_id=?, "
            "value_wikidata_id='QG1', valid_from='2010-01-01', "
            "valid_from_precision=11, valid_to='2020-01-01', "
            "valid_to_precision=11, quality_flags_json='[]' "
            "WHERE statement_id='member-2'",
            (person, group),
        )
        self.connection.commit()

        dataset, _report = generate_dataset(self.connection)
        for question in dataset["questions"]:
            if question["type"] != "member_at_date":
                continue
            option_values = {option["value"] for option in question["options"]}
            self.assertEqual(len(option_values & {"QP1", "QP2"}), 1)

    def test_insufficient_relation_pool_is_reported(self):
        self.connection.execute(
            "UPDATE facts SET status='rejected', status_reason='test_pool' "
            "WHERE predicate='has_member' AND statement_id NOT IN ('has-1', 'has-2', 'has-3')"
        )
        self.connection.commit()
        _dataset, report = generate_dataset(self.connection)
        self.assertEqual(report["accepted_by_type"]["member_for_group"], 0)
        self.assertEqual(report["rejected_by_reason"]["insufficient_nonmember_distractors"], 3)

    def test_output_is_canonical_and_independent_of_database_row_ids(self):
        first, first_report = generate_dataset(self.connection)
        reordered_languages, reordered_report = generate_dataset(
            self.connection, languages=("en", "pt-BR")
        )
        self.assertEqual(first, reordered_languages)
        self.assertEqual(first_report, reordered_report)
        other = build_quiz_database(reverse=True)
        try:
            second, second_report = generate_dataset(other)
        finally:
            other.close()
        self.assertEqual(first, second)
        self.assertEqual(first_report, second_report)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "questions.json"
            first_bytes = write_json_atomic(path, first, validate_dataset)
            second_bytes = write_json_atomic(path, second, validate_dataset)
            self.assertEqual(first_bytes, second_bytes)
            self.assertEqual(path.read_bytes(), first_bytes)

    def test_dataset_version_changes_when_a_fact_moves_to_another_subject(self):
        first, _report = generate_dataset(self.connection)
        moved = build_quiz_database()
        try:
            new_subject = moved.execute(
                "SELECT id FROM entities WHERE wikidata_id='QGR'"
            ).fetchone()[0]
            moved.execute(
                "UPDATE facts SET subject_entity_id=? WHERE statement_id='formation-1'",
                (new_subject,),
            )
            moved.commit()
            second, _report = generate_dataset(moved)
        finally:
            moved.close()
        self.assertNotEqual(first["dataset_version"], second["dataset_version"])

    def test_validation_runs_before_replacing_the_destination(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "invalid.json"
            with self.assertRaisesRegex(ValueError, "schema_version"):
                write_json_atomic(path, {}, validate_dataset)
            self.assertFalse(path.exists())

    def test_session_is_deterministic_and_persists_filters_and_timer(self):
        dataset, _report = generate_dataset(self.connection)
        config = QuizConfig(
            language="pt-BR",
            seed="mesma-semente",
            timer_seconds=25,
        )
        first = create_session(dataset, config)
        second = create_session(dataset, config)
        self.assertEqual(first, second)
        self.assertEqual(len(first["questions"]), 10)
        self.assertEqual(first["config"]["timer_seconds"], 25)
        self.assertTrue(all(question["language"] == "pt-BR" for question in first["questions"]))
        self.assertEqual(len({question["semantic_id"] for question in first["questions"]}), 10)
        easy = create_session(
            dataset,
            QuizConfig(language="en", seed="expert", play_mode="expert"),
        )
        self.assertTrue(all(question["play_mode"] == "expert" for question in easy["questions"]))
        people = create_session(
            dataset,
            QuizConfig(language="pt-BR", seed="people", theme="people"),
        )
        self.assertTrue(all(question["theme"] == "people" for question in people["questions"]))
        with self.assertRaises(InsufficientQuestionsError):
            create_session(dataset, QuizConfig(language="en", seed="x", theme="unknown"))

    def test_difficulty_variants_preserve_semantics_and_audit_clues(self):
        dataset, report = generate_dataset(self.connection)
        by_base = {}
        for question in dataset["questions"]:
            if question["language"] != "en":
                continue
            by_base.setdefault(question["base_logical_id"], []).append(question)
            self.assertEqual(
                {item["fact_base_id"] for clue in question["clues_available"] for item in clue["evidence"]},
                {fact_id for clue in question["clues_available"] for fact_id in clue["fact_base_ids"]},
            )
            if question["play_mode"] == "expert":
                self.assertEqual(question["clues_available"], [])
                self.assertEqual(question["clues_shown"], [])
        self.assertTrue(by_base)
        for variants in by_base.values():
            self.assertEqual({item["play_mode"] for item in variants}, {"assisted", "standard", "expert"})
            self.assertEqual(len({item["semantic_id"] for item in variants}), 1)
            self.assertEqual(len({item["answer_option_id"] for item in variants}), 1)
        self.assertEqual(report["accepted_logical"], len(by_base))
        self.assertEqual(report["variants_by_play_mode"], {
            "assisted": len(by_base), "standard": len(by_base), "expert": len(by_base)
        })

    def test_play_modes_select_the_same_semantic_questions(self):
        dataset, _report = generate_dataset(self.connection)
        sessions = [
            create_session(
                dataset,
                QuizConfig(language="en", seed="same-round", play_mode=play_mode),
            )
            for play_mode in ("assisted", "standard", "expert")
        ]
        self.assertEqual(
            [[question["semantic_id"] for question in session["questions"]] for session in sessions],
            [[question["semantic_id"] for question in sessions[0]["questions"]]] * 3,
        )
        self.assertEqual(
            [[option["id"] for option in question["options"]] for question in sessions[0]["questions"]],
            [[option["id"] for option in question["options"]] for question in sessions[2]["questions"]],
        )

    def test_comparison_decade_follows_the_answer_not_the_distractors(self):
        for index, year in enumerate(range(2009, 2016), start=1):
            self.connection.execute(
                "UPDATE facts SET value_time=? WHERE statement_id=?",
                (str(year), f"formation-{index}"),
            )
        self.connection.commit()
        dataset, _report = generate_dataset(self.connection)
        comparisons = [
            question for question in dataset["questions"]
            if question["language"] == "en"
            and question["play_mode"] == "standard"
            and question["type"] == "chronological_comparison"
            and question["prompt"] == "Which of these groups was formed first?"
        ]
        earliest = next(
            question for question in comparisons
            if next(
                option["label"] for option in question["options"]
                if option["id"] == question["answer_option_id"]
            ) == "Group 1"
        )
        self.assertIn("QG2", earliest["group_ids"])
        self.assertEqual(earliest["decades"], [2000])
        for question in comparisons:
            answer = next(
                option for option in question["options"]
                if option["id"] == question["answer_option_id"]
            )
            formed_decade = 2000 if answer["label"] == "Group 1" else 2010
            self.assertEqual(question["decades"], [formed_decade])

    def test_pageview_relevance_changes_session_pools_without_changing_variants(self):
        dataset, _report = generate_dataset(self.connection)
        logical_ids = sorted({question["logical_id"] for question in dataset["questions"]})
        popular = set(logical_ids[:20])
        for question in dataset["questions"]:
            question["group_relevance_score"] = (
                ASSISTED_MIN_SCORE if question["logical_id"] in popular
                else EXPERT_MAX_SCORE
            )
        validate_dataset(dataset)
        assisted = create_session(dataset, QuizConfig("en", "relevance", play_mode="assisted"))
        expert = create_session(dataset, QuizConfig("en", "relevance", play_mode="expert"))
        self.assertTrue(all(q["group_relevance_score"] >= ASSISTED_MIN_SCORE for q in assisted["questions"]))
        self.assertTrue(all(q["group_relevance_score"] <= EXPERT_MAX_SCORE for q in expert["questions"]))
        self.assertNotEqual(
            [q["semantic_id"] for q in assisted["questions"]],
            [q["semantic_id"] for q in expert["questions"]],
        )

    def test_partial_pageviews_keep_the_unfiltered_pool(self):
        dataset, _report = generate_dataset(self.connection)
        self.assertTrue(all("group_relevance_score" not in question for question in dataset["questions"]))
        logical_ids = sorted({question["logical_id"] for question in dataset["questions"]})
        measured = set(logical_ids[:15])
        for question in dataset["questions"]:
            if question["logical_id"] in measured and question.get("group_ids"):
                question["group_relevance_score"] = ASSISTED_MIN_SCORE
        self.assertTrue(any(
            question.get("group_ids") and question.get("group_relevance_score") is None
            for question in dataset["questions"]
        ))
        validate_dataset(dataset)
        standard = create_session(dataset, QuizConfig("en", "partial", play_mode="standard"))
        assisted = create_session(dataset, QuizConfig("en", "partial", play_mode="assisted"))
        expert = create_session(dataset, QuizConfig("en", "partial", play_mode="expert"))
        standard_ids = [question["semantic_id"] for question in standard["questions"]]
        self.assertEqual([question["semantic_id"] for question in assisted["questions"]], standard_ids)
        self.assertEqual([question["semantic_id"] for question in expert["questions"]], standard_ids)

    def test_relevance_pool_falls_back_at_nine_and_filters_at_ten(self):
        dataset, _report = generate_dataset(self.connection)
        logical_ids = sorted({question["logical_id"] for question in dataset["questions"]})
        popular_ids = set(logical_ids[:9])
        for question in dataset["questions"]:
            question["group_relevance_score"] = (
                ASSISTED_MIN_SCORE
                if question["logical_id"] in popular_ids
                else EXPERT_MAX_SCORE
            )
        standard = create_session(dataset, QuizConfig("en", "boundary", play_mode="standard"))
        assisted = create_session(dataset, QuizConfig("en", "boundary", play_mode="assisted"))
        self.assertEqual(
            [question["semantic_id"] for question in assisted["questions"]],
            [question["semantic_id"] for question in standard["questions"]],
        )

        tenth_id = logical_ids[9]
        for question in dataset["questions"]:
            if question["logical_id"] == tenth_id:
                question["group_relevance_score"] = ASSISTED_MIN_SCORE
        assisted = create_session(dataset, QuizConfig("en", "boundary", play_mode="assisted"))
        self.assertEqual(
            {question["logical_id"] for question in assisted["questions"]},
            set(logical_ids[:10]),
        )
    def test_create_session_validates_config(self):
        dataset, _report = generate_dataset(self.connection)

        with self.assertRaisesRegex(ValueError, "unsupported session language"):
            create_session(dataset, QuizConfig(language="es", seed="test"))

        with self.assertRaisesRegex(ValueError, "unsupported play mode"):
            create_session(dataset, QuizConfig(language="en", seed="test", play_mode="invalid"))

        with self.assertRaisesRegex(ValueError, "timer_seconds must be greater than zero"):
            create_session(dataset, QuizConfig(language="en", seed="test", timer_seconds=0))

        with self.assertRaisesRegex(ValueError, "unsupported decade"):
            create_session(dataset, QuizConfig(language="en", seed="test", decade=1980))

    def test_decade_clue_never_isolates_one_time_option(self):
        dataset, _report = generate_dataset(self.connection)
        for question in dataset["questions"]:
            for _clue in question["clues_available"]:
                if question["options"][0]["value_type"] != "time":
                    continue
                answer = next(
                    option["value"] for option in question["options"]
                    if option["id"] == question["answer_option_id"]
                )
                matching_count = sum(option["value"][:3] == answer[:3] for option in question["options"])
                self.assertGreaterEqual(matching_count, 2)
                self.assertLess(matching_count, len(question["options"]))

    def test_clues_do_not_repeat_entity_answers_or_option_labels(self):
        dataset, _report = generate_dataset(self.connection)
        for question in dataset["questions"]:
            entity_options = {
                option["label"].casefold()
                for option in question["options"]
                if option["value_type"] in {"group", "person", "organization", "release"}
            }
            for clue in question["clues_available"]:
                normalized = clue["text"].casefold()
                self.assertTrue(all(label not in normalized for label in entity_options))

    def test_comparisons_use_each_answer_fact_once(self):
        dataset, report = generate_dataset(self.connection)
        comparisons = [
            question
            for question in dataset["questions"]
            if question["language"] == "en"
            and question["play_mode"] == "standard"
            and question["type"] == "chronological_comparison"
        ]
        self.assertTrue(all(len(question["fact_base_ids"]) == 4 for question in comparisons))
        answer_fact_ids = []
        for question in comparisons:
            answer_qid = next(
                option["value"]
                for option in question["options"]
                if option["id"] == question["answer_option_id"]
            )
            answer_kind = question["options"][0]["value_type"]
            predicate = "formed_on" if answer_kind == "group" else "born_on"
            statement_id = self.connection.execute(
                """
                SELECT f.statement_id
                FROM facts f JOIN entities e ON e.id=f.subject_entity_id
                WHERE e.wikidata_id=? AND f.predicate=? AND f.status='accepted'
                """,
                (answer_qid, predicate),
            ).fetchone()[0]
            self.assertIn(statement_id, question["fact_base_ids"])
            answer_fact_ids.append(statement_id)
        self.assertEqual(len(answer_fact_ids), len(set(answer_fact_ids)))
        english_questions = [
            question
            for question in dataset["questions"]
            if question["language"] == "en"
        ]
        distinct_fact_ids = {
            fact_id
            for question in english_questions
            for fact_id in question["fact_base_ids"]
        }
        self.assertEqual(
            report["accepted_distinct_fact_bases"],
            len(distinct_fact_ids),
        )
        self.assertLess(
            report["accepted_distinct_fact_bases"],
            report["accepted_logical"],
        )

    def test_schema_rejects_semantic_duplicates_and_invalid_evidence(self):
        dataset, _report = generate_dataset(self.connection)
        duplicate = json.loads(json.dumps(dataset))
        duplicate_question = dict(duplicate["questions"][0])
        duplicate_question["id"] = "f" * 64
        duplicate_question["logical_id"] = "e" * 64
        duplicate["questions"].append(duplicate_question)
        duplicate["logical_question_count"] += 1
        duplicate["language_variant_count"] += 1
        with self.assertRaisesRegex(ValueError, "duplicate semantic"):
            validate_dataset(duplicate)

        invalid_url = json.loads(json.dumps(dataset))
        invalid_url["questions"][0]["evidence"][0]["source_url"] = "http://example.com"
        with self.assertRaisesRegex(ValueError, "evidence.source_url"):
            validate_dataset(invalid_url)

        expert_clue = json.loads(json.dumps(dataset))
        assisted = next(
            question
            for question in expert_clue["questions"]
            if question["play_mode"] == "assisted" and question["clues_available"]
        )
        assisted["play_mode"] = "expert"
        assisted["clues_shown"] = []
        with self.assertRaisesRegex(ValueError, "expert mode has no clues"):
            validate_dataset(expert_clue)

        different_answer = json.loads(json.dumps(dataset))
        expert = next(
            question
            for question in different_answer["questions"]
            if question["play_mode"] == "expert"
        )
        expert["answer_option_id"] = next(
            option["id"] for option in expert["options"]
            if option["id"] != expert["answer_option_id"]
        )
        with self.assertRaisesRegex(ValueError, "play mode question equivalence"):
            validate_dataset(different_answer)

    def test_rejected_conflicting_and_imprecise_facts_do_not_leak(self):
        dataset, report = generate_dataset(self.connection)
        serialized = json.dumps(dataset, ensure_ascii=False)
        self.assertNotIn("Rejected group", serialized)
        self.assertNotIn("Conflicted group", serialized)
        self.assertEqual(
            report["rejected_by_reason"]["fact_rejected__missing_evidence"], 1
        )
        self.assertEqual(
            report["rejected_by_reason"]["fact_conflict__same_rank_values_differ"], 1
        )
        self.assertEqual(report["rejected_by_reason"]["open_conflict"], 1)
        age_text = " ".join(
            question["prompt"]
            for question in dataset["questions"]
            if question["type"] == "age_on_date"
        )
        self.assertNotIn("Person 7", age_text)
        self.assertEqual(report["rejected_by_reason"]["insufficient_precision_for_age"], 1)
        member_at_date = [
            question for question in dataset["questions"]
            if question["type"] == "member_at_date"
            and question["play_mode"] == "standard"
        ]
        self.assertEqual(len(member_at_date), 2)
        self.assertIn("membership_interval_not_eligible", report["rejected_by_reason"])
        person_one_age = next(
            question for question in dataset["questions"]
            if question["language"] == "en"
            and question["type"] == "age_on_date"
            and "Person 1" in question["prompt"]
        )
        answer = next(
            option for option in person_one_age["options"]
            if option["id"] == person_one_age["answer_option_id"]
        )
        self.assertEqual(answer["value"], "35")

    def test_portuguese_templates_keep_proper_names_and_english_aliases(self):
        dataset, _report = generate_dataset(self.connection)
        question = next(
            item for item in dataset["questions"]
            if item["language"] == "pt-BR"
            and item["type"] == "formation_year"
            and "Group 1" in item["prompt"]
        )
        self.assertIn("Group 1", question["prompt"])
        self.assertNotIn("Grupo 1", question["prompt"])

    def test_cli_reads_existing_database_and_writes_all_artifacts(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            database = root / "facts.db"
            disk = sqlite3.connect(database)
            try:
                self.connection.backup(disk)
            finally:
                disk.close()
            output = root / "questions.json"
            report = root / "report.json"
            session = root / "session.json"
            arguments = [
                "--database", str(database), "--output", str(output),
                "--report", str(report), "--session-output", str(session),
                "--seed", "fixture", "--timer-seconds", "15",
            ]
            self.assertEqual(quiz_main(arguments), 0)
            first_bytes = (output.read_bytes(), report.read_bytes(), session.read_bytes())
            self.assertEqual(quiz_main(arguments), 0)
            self.assertEqual(
                first_bytes,
                (output.read_bytes(), report.read_bytes(), session.read_bytes()),
            )


def _named_prompt_patterns():
    """Per-type regexes that capture the entity each prompt names."""
    return {
        "age_on_date": (
            r"How old was (.+) on .+", r"Quantos anos (.+) tinha em .+",
        ),
        "birth_date_or_place": (
            r"When was (.+) born\?", r"Em que data (.+) nasceu\?",
        ),
        "formation_year": (
            r"In which year was (.+) formed\?", r"Em que ano (.+) foi formado\?",
        ),
        "group_for_member": (
            r"Which of these groups is (.+) linked to\?",
            r"Qual destes grupos aparece ligado a (.+)\?",
        ),
        "group_for_record_label": (
            r"Which of these groups is linked to the record label (.+)\?",
            r"Qual destes grupos aparece ligado à gravadora (.+)\?",
        ),
        "group_for_release": (
            r"Which of these groups released (?:the (?:album|single) )?(.+)\?", r"Qual destes grupos lançou (?:o (?:álbum|single) )?(.+)\?",
        ),
        "member_at_date": (
            r"Who was a member of (.+) on .+", r"Quem fazia parte de (.+) em .+",
        ),
        "member_for_group": (
            r"Which of these artists is linked to the group (.+)\?",
            r"Qual destes artistas aparece ligado ao grupo (.+)\?",
        ),
        "record_label_for_group": (
            r"Which of these record labels is linked to the group (.+)\?",
            r"Qual destas gravadoras aparece ligada ao grupo (.+)\?",
        ),
        "release_for_group": (
            r"Which of these releases is by (.+)\?", r"Qual destes lançamentos é de (.+)\?",
        ),
        "release_year": (
            r"In which year was (?:the (?:album|single) )?(.+) released\?", r"Em que ano (?:o (?:álbum|single) )?(.+) foi lançado\?",
        ),
    }


def _entity_named_in_prompt(question):
    """Extract the entity name each template places in the prompt."""
    for pattern in _named_prompt_patterns().get(question["type"], ()):
        match = re.fullmatch(pattern, question["prompt"])
        if match:
            return match.group(1).strip()
    return None


_NAMED_PROMPT_TYPES = frozenset(_named_prompt_patterns())


def _label_mentions(label, identity):
    def tokens(value):
        normalized = unicodedata.normalize("NFKD", value).casefold()
        characters = (
            character if character.isalnum() else " "
            for character in normalized
            if not unicodedata.combining(character)
        )
        return tuple("".join(characters).split())

    label_tokens, identity_tokens = tokens(label), tokens(identity)
    if not identity_tokens:
        return False
    if len(identity_tokens) == 1 and len(identity_tokens[0]) < 3:
        return False
    width = len(identity_tokens)
    if any(
        label_tokens[index:index + width] == identity_tokens
        for index in range(len(label_tokens) - width + 1)
    ):
        return True
    identity_compact = "".join(identity_tokens)
    for start in range(len(label_tokens)):
        candidate = ""
        for token in label_tokens[start:]:
            candidate += token
            if candidate == identity_compact:
                return True
            if len(candidate) >= len(identity_compact):
                break
    return False


def build_quiz_database(reverse=False):
    connection = sqlite3.connect(":memory:")
    connection.row_factory = sqlite3.Row
    connection.executescript(
        """
        CREATE TABLE entities(
            id INTEGER PRIMARY KEY, wikidata_id TEXT, entity_type TEXT, canonical_name TEXT
        );
        CREATE TABLE entity_aliases(
            entity_id INTEGER, language TEXT, name TEXT, alias_type TEXT
        );
        CREATE TABLE facts(
            id INTEGER PRIMARY KEY, statement_id TEXT, subject_entity_id INTEGER,
            predicate TEXT, property_id TEXT, rank TEXT, value_wikidata_id TEXT,
            value_entity_id INTEGER, value_time TEXT, value_precision INTEGER,
            valid_from TEXT, valid_from_precision INTEGER, valid_to TEXT,
            valid_to_precision INTEGER, qualifiers_json TEXT, references_json TEXT,
            status TEXT, status_reason TEXT, quality_flags_json TEXT, extractor_version TEXT
        );
        CREATE TABLE wikidata_entity_snapshots(
            id INTEGER PRIMARY KEY, wikidata_id TEXT, external_revision_id INTEGER
        );
        CREATE TABLE source_pages(
            id INTEGER PRIMARY KEY, provider TEXT, language TEXT, external_page_id INTEGER
        );
        CREATE TABLE source_revisions(
            id INTEGER PRIMARY KEY, source_page_id INTEGER, external_revision_id INTEGER
        );
        CREATE TABLE fact_evidence(
            fact_id INTEGER, evidence_type TEXT, source_key TEXT, locator TEXT,
            reference_hash TEXT, snippet TEXT, wikidata_snapshot_id INTEGER,
            source_revision_id INTEGER
        );
        """
    )
    entity_specs = [
        (f"QG{index}", "group", f"Group {index}") for index in range(1, 8)
    ] + [
        (f"QL{index}", "organization", f"Label {index}") for index in range(1, 8)
    ] + [
        (f"QP{index}", "person", f"Person {index}") for index in range(1, 8)
    ] + [
        ("QGR", "group", "Rejected group"),
        ("QGC", "group", "Conflicted group"),
    ] + [
        (f"QR{index}", "album", f"Release {index}") for index in range(1, 9)
    ]
    ordered_entities = list(reversed(entity_specs)) if reverse else entity_specs
    ids = {}
    for qid, entity_type, name in ordered_entities:
        cursor = connection.execute(
            "INSERT INTO entities(wikidata_id, entity_type, canonical_name) VALUES (?, ?, ?)",
            (qid, entity_type, name),
        )
        ids[qid] = cursor.lastrowid
        connection.execute(
            "INSERT INTO entity_aliases(entity_id, language, name, alias_type) VALUES (?, 'en', ?, 'label')",
            (cursor.lastrowid, name),
        )
    connection.execute(
        "INSERT INTO wikidata_entity_snapshots VALUES (1, 'QSOURCE', 987654)"
    )
    facts = []
    for index in range(1, 8):
        facts.append((f"formation-{index}", f"QG{index}", "formed_on", None, f"200{index}", 9, None, None, None, None, "accepted", None, []))
        precision = 9 if index == 7 else 11
        born = f"199{index}" if precision == 9 else f"199{index}-0{index}-1{index}"
        flags = ["insufficient_precision_for_age"] if precision == 9 else []
        facts.append((f"born-{index}", f"QP{index}", "born_on", None, born, precision, None, None, None, None, "accepted", None, flags))
        if index == 1:
            start, start_precision, end, end_precision, member_flags = (
                "2010-01-01", 11, "2020-01-01", 11, []
            )
        else:
            start = start_precision = end = end_precision = None
            member_flags = ["membership_start_unknown"]
        facts.append((f"has-{index}", f"QG{index}", "has_member", f"QP{index}", None, None, start, start_precision, end, end_precision, "accepted", None, member_flags))
        facts.append((f"member-{index}", f"QP{index}", "member_of", f"QG{index}", None, None, start, start_precision, end, end_precision, "accepted", None, member_flags))
        facts.append((f"label-{index}", f"QG{index}", "record_label", f"QL{index}", None, None, None, None, None, None, "accepted", None, []))
    facts.extend(
        [
            ("rejected", "QGR", "formed_on", None, "2015", 9, None, None, None, None, "rejected", "missing_evidence", []),
            ("conflict", "QGC", "formed_on", None, "2016", 9, None, None, None, None, "conflict", "same_rank_values_differ", []),
            ("conflict-accepted", "QGC", "formed_on", None, "2017", 9, None, None, None, None, "accepted", None, []),
        ]
    )
    for index in range(1, 9):
        group_index = min(index, 7)
        facts.append((
            f"performer-{index}", f"QR{index}", "performed_by",
            f"QG{group_index}", None, None, None, None, None, None,
            "accepted", None, [],
        ))
        released_year = 2007 + index if index <= 2 else 2009 + index
        facts.append((
            f"released-{index}", f"QR{index}", "released_on", None,
            f"{released_year:04d}-01-{index:02d}", 11,
            None, None, None, None, "accepted", None, [],
        ))
    ordered_facts = list(reversed(facts)) if reverse else facts
    for item in ordered_facts:
        (
            statement_id, subject_qid, predicate, value_qid, value_time, precision,
            valid_from, valid_from_precision, valid_to, valid_to_precision,
            status, reason, flags,
        ) = item
        cursor = connection.execute(
            """
            INSERT INTO facts(
                statement_id, subject_entity_id, predicate, property_id, rank,
                value_wikidata_id, value_entity_id, value_time, value_precision,
                valid_from, valid_from_precision, valid_to, valid_to_precision,
                qualifiers_json, references_json, status, status_reason,
                quality_flags_json, extractor_version
            ) VALUES (?, ?, ?, 'PTEST', 'normal', ?, ?, ?, ?, ?, ?, ?, ?, '{}', '[]', ?, ?, ?, 'fixture-v1')
            """,
            (
                statement_id, ids[subject_qid], predicate, value_qid,
                ids[value_qid] if value_qid else None, value_time, precision,
                valid_from, valid_from_precision, valid_to, valid_to_precision,
                status, reason, json.dumps(flags),
            ),
        )
        if status == "accepted":
            connection.execute(
                """
                INSERT INTO fact_evidence(
                    fact_id, evidence_type, source_key, locator, reference_hash,
                    wikidata_snapshot_id
                ) VALUES (?, 'wikidata_reference', 'domain:example.com', ?, 'ref', 1)
                """,
                (cursor.lastrowid, f"claims/PTEST/{statement_id}/references/ref"),
            )
    connection.commit()
    return connection


if __name__ == "__main__":
    unittest.main()
