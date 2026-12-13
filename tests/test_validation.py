import copy
import hashlib
import json
import unittest
from pathlib import Path
from typing import ClassVar

from kpop_scraping.entities import GREGORIAN_CALENDAR, TimeValue, parse_statements
from kpop_scraping.evidence import (
    INFOBOX_LABEL_FIELDS,
    INFOBOX_MEMBER_FIELDS,
    WikipediaPage,
    assess_references,
    formation_category_check,
    formation_date_evidence,
    genre_evidence,
    infobox_evidence,
    membership_evidence,
    place_evidence,
    record_label_evidence,
    text_evidence,
)
from kpop_scraping.facts import group_fact_candidates, person_fact_candidates
from kpop_scraping.sources import (
    RELIABLE,
    RELIABLE_SOURCES,
    UNRELIABLE,
    UNREVIEWED,
    classify_source,
    registrable_domain,
)
from kpop_scraping.validation import ValidationContext, validate_facts

from tests.wikidata_fixture import (
    NAYEON,
    RED_VELVET,
    SUNMI,
    SUNYE,
    TWICE,
    WENDY,
    WONDER_GIRLS,
    YERI,
    load_fixture,
    statement,
)


EDITORIAL_FIXTURE = Path(__file__).parent / "fixtures" / "wikipedia_evidence_cases.json"
SOURCE_COVERAGE_FIXTURE = Path(__file__).parent / "fixtures" / "reference_source_coverage.json"
FORMATION_CATEGORY_FIXTURE = Path(__file__).parent / "fixtures" / "formation_category_cases.json"
FORMATION_FALSE_NEGATIVE_FIXTURE = (
    Path(__file__).parent / "fixtures" / "formation_false_negative_cases.json"
)


def page(extract, source_revision_id=1, title=""):
    return WikipediaPage(source_revision_id, "en", 10, 20, extract, title)


def decisions_by_predicate(decisions):
    result = {}
    for decision in decisions:
        result.setdefault(decision.candidate.predicate, []).append(decision)
    return result


class ValidationTest(unittest.TestCase):
    def setUp(self):
        self.fixture = load_fixture()
        self.subjects = self.fixture["subject_profile"]
        self.pages = {
            item["wikidata_id"]: page(item["extract"], index + 1)
            for index, item in enumerate(self.fixture["wikipedia_pages"])
        }

    def context(self, **names):
        entity_types = {
            TWICE: "group",
            RED_VELVET: "group",
            WONDER_GIRLS: "group",
            NAYEON: "person",
            WENDY: "person",
            YERI: "person",
            SUNYE: "person",
            SUNMI: "person",
        }
        for qid in self.fixture["label_profile"]:
            entity_types.setdefault(qid, "place")
        return ValidationContext(
            names={key: tuple(value) for key, value in names.items()},
            entity_types=entity_types,
            group_pages=self.pages,
        )

    def test_preferred_rank_supersedes_normal_values(self):
        extracted = group_fact_candidates(RED_VELVET, self.subjects[RED_VELVET])
        genres = decisions_by_predicate(
            validate_facts(extracted.candidates, self.context())
        )["genre"]
        self.assertEqual(
            [(d.candidate.statement.rank, d.status, d.reason) for d in genres],
            [
                ("preferred", "rejected", "unreliable_reference_source"),
                ("normal", "superseded", "preferred_rank_exists"),
            ],
        )
        self.assertEqual(genres[0].evidence, ())

    def test_deprecated_statement_is_ignored(self):
        entity = copy.deepcopy(self.subjects[RED_VELVET])
        statement(entity, "P495")["rank"] = "deprecated"
        extracted = group_fact_candidates(RED_VELVET, entity)
        self.assertNotIn("origin_country", {c.predicate for c in extracted.candidates})
        self.assertEqual(extracted.ignored, 1)

    def test_divergent_values_with_same_rank_are_conflicts(self):
        entity = copy.deepcopy(self.subjects[NAYEON])
        second = copy.deepcopy(statement(entity, "P569"))
        second["id"] = f"{NAYEON}$conflicting-birth-date"
        second["mainsnak"]["datavalue"]["value"]["time"] = "+1995-09-21T00:00:00Z"
        entity["claims"]["P569"].append(second)
        extracted = person_fact_candidates(NAYEON, entity, {TWICE})
        born = decisions_by_predicate(validate_facts(extracted.candidates, self.context()))["born_on"]
        self.assertEqual(
            [(d.status, d.reason) for d in born],
            [("conflict", "same_rank_values_differ")] * 2,
        )
        self.assertTrue(all(d.evidence for d in born))

    def test_less_precise_compatible_date_is_not_a_conflict(self):
        entity = copy.deepcopy(self.subjects[NAYEON])
        year_only = copy.deepcopy(statement(entity, "P569"))
        year_only["id"] = f"{NAYEON}$year-only-birth-date"
        year_only["mainsnak"]["datavalue"]["value"].update(
            {"time": "+1995-00-00T00:00:00Z", "precision": 9}
        )
        entity["claims"]["P569"].append(year_only)
        extracted = person_fact_candidates(NAYEON, entity, {TWICE})
        born = decisions_by_predicate(validate_facts(extracted.candidates, self.context()))["born_on"]
        self.assertEqual([d.status for d in born], ["accepted", "superseded"])
        self.assertIn("insufficient_precision_for_age", born[1].flags)
        self.assertNotIn("insufficient_precision_for_age", born[0].flags)

    def test_fact_without_sufficient_reference_or_page_is_rejected(self):
        # Yeri's birth date only cites P143 and person pages are not collected.
        extracted = person_fact_candidates(YERI, self.subjects[YERI], {RED_VELVET})
        born = decisions_by_predicate(validate_facts(extracted.candidates, self.context()))["born_on"]
        self.assertEqual((born[0].status, born[0].reason), ("rejected", "missing_evidence"))
        self.assertEqual(born[0].evidence, ())

    def test_year_precision_formation_without_formation_sentence_is_rejected(self):
        extracted = group_fact_candidates(WONDER_GIRLS, self.subjects[WONDER_GIRLS])
        formed = decisions_by_predicate(validate_facts(extracted.candidates, self.context()))["formed_on"]
        self.assertEqual(formed[0].candidate.time.value, "2007")
        self.assertEqual((formed[0].status, formed[0].reason), ("rejected", "missing_evidence"))
        self.assertIn("precision_below_day", formed[0].flags)

    def test_multiple_start_qualifiers_are_rejected(self):
        extracted = group_fact_candidates(WONDER_GIRLS, self.subjects[WONDER_GIRLS])
        members = decisions_by_predicate(
            validate_facts(extracted.candidates, self.context(**{SUNYE: ["Sunye"]}))
        )["has_member"]
        by_member = {d.candidate.value_id: d for d in members}
        self.assertEqual(by_member[SUNMI].reason, "ambiguous_temporal_qualifiers")
        self.assertEqual(by_member[SUNYE].status, "conflict")
        self.assertEqual(by_member[SUNYE].reason, "membership_counterpart_unverified")
        self.assertIn("validity_not_evidenced", by_member[SUNYE].flags)
        self.assertIn("extract[", by_member[SUNYE].evidence[0].locator)

    def test_membership_periods_from_both_sides_must_agree(self):
        group = copy.deepcopy(self.subjects[RED_VELVET])
        yeri_member = statement(group, "P527", 1)
        yeri_member["qualifiers"]["P580"][0]["datavalue"]["value"]["time"] = "+2016-03-17T00:00:00Z"
        candidates = (
            group_fact_candidates(RED_VELVET, group).candidates
            + person_fact_candidates(YERI, self.subjects[YERI], {RED_VELVET}).candidates
        )
        decisions = validate_facts(candidates, self.context(**{YERI: ["Yeri"]}))
        membership = [
            (d.candidate.predicate, d.status, d.reason)
            for d in decisions
            if d.candidate.predicate in {"has_member", "member_of"}
            and YERI in {d.candidate.subject_id, d.candidate.value_id}
        ]
        self.assertEqual(
            membership,
            [
                ("has_member", "conflict", "membership_period_mismatch"),
                ("member_of", "conflict", "membership_period_mismatch"),
            ],
        )

    def test_asymmetric_membership_period_is_not_eligible(self):
        group = copy.deepcopy(self.subjects[RED_VELVET])
        person = copy.deepcopy(self.subjects[YERI])
        del statement(person, "P463")["qualifiers"]["P580"]
        candidates = (
            group_fact_candidates(RED_VELVET, group).candidates
            + person_fact_candidates(YERI, person, {RED_VELVET}).candidates
        )
        decisions = validate_facts(candidates, self.context(**{YERI: ["Yeri"]}))
        membership = [
            (d.candidate.predicate, d.status, d.reason)
            for d in decisions
            if d.candidate.predicate in {"has_member", "member_of"}
            and YERI in {d.candidate.subject_id, d.candidate.value_id}
        ]
        self.assertEqual(
            membership,
            [
                ("has_member", "conflict", "membership_period_unconfirmed"),
                ("member_of", "conflict", "membership_period_unconfirmed"),
            ],
        )

    def test_membership_without_counterpart_is_not_eligible(self):
        extracted = person_fact_candidates(YERI, self.subjects[YERI], {RED_VELVET})
        decisions = validate_facts(extracted.candidates, self.context(**{YERI: ["Yeri"]}))
        membership = decisions_by_predicate(decisions)["member_of"]
        self.assertEqual(
            [(d.status, d.reason) for d in membership],
            [("rejected", "missing_evidence")],
        )

    def test_member_of_link_outside_catalog_is_ignored(self):
        extracted = person_fact_candidates(WENDY, self.subjects[WENDY], {RED_VELVET})
        values = [c.value_id for c in extracted.candidates if c.predicate == "member_of"]
        self.assertEqual(values, [RED_VELVET])
        self.assertEqual(extracted.ignored, 1)


class WikipediaEvidenceTest(unittest.TestCase):
    def test_name_match_respects_hyphenated_words(self):
        text = page("Twice is a group with genres including K-pop and dance-pop.")
        self.assertIsNone(genre_evidence(text, ["pop"], ["Twice"]))
        evidence = genre_evidence(text, ["K-pop"], ["Twice"])
        start = text.extract.index("K-pop")
        self.assertTrue(evidence.locator.endswith(f"#extract[{start}:{start + 5}]"))
        self.assertEqual(evidence.snippet, text.extract)

    def test_genre_inside_a_title_is_not_evidence(self):
        text = page("Almeng is a South Korean singing duo known for appearing on K-pop Star Season 3.")
        self.assertIsNone(genre_evidence(text, ["K-pop"], ["Almeng"]))

    def test_place_requires_formation_sentence(self):
        busking = page(
            "A.C.E is a South Korean boy band formed by Beat Interactive. "
            "The group gained a following busking in Seoul."
        )
        self.assertIsNone(place_evidence(busking, ["Seoul"], ["A.C.E"], False))
        formed = page("A.cian is a South Korean boy band formed by Wings Entertainment in Seoul.")
        evidence = place_evidence(formed, ["Seoul"], ["A.cian"], False)
        self.assertEqual(evidence.snippet, formed.extract)

    def test_member_name_must_be_capitalized_and_near_membership_words(self):
        text = page("A sunny day. The group consists of Sunny and Yuri.")
        evidence = membership_evidence(text, ["Sunny"], ["The group"])
        self.assertTrue(evidence.locator.endswith("#extract[35:40]"))
        listed = page("It was formed in 1996 with four members. They were Teddy and Danny.")
        self.assertIsNone(membership_evidence(listed, ["Teddy"], ["It"]))
        award = page("Sunny won an award.")
        self.assertIsNone(membership_evidence(award, ["Sunny"], ["Sunny"]))

    def test_formation_date_ignores_debut_sentence(self):
        value = TimeValue("2015-10-20", 11, GREGORIAN_CALENDAR)
        debut = page("Twice was formed under Sixteen and debuted on October 20, 2015.")
        self.assertIsNone(formation_date_evidence(debut, value, ["Twice"]))
        formed = page("The group was formed on October 20, 2015. It debuted later.")
        self.assertIsNotNone(formation_date_evidence(formed, value, ["The group"]))

    def test_formation_fact_belongs_to_group_clause(self):
        value_2015 = TimeValue("2015", 9, GREGORIAN_CALENDAR)
        value_2012 = TimeValue("2012", 9, GREGORIAN_CALENDAR)
        value_2016 = TimeValue("2016", 9, GREGORIAN_CALENDAR)
        charity = page("Twice member Mina created a charity in 2015 in Seoul.")
        self.assertIsNone(formation_date_evidence(charity, value_2015, ["Twice"]))
        self.assertIsNone(place_evidence(charity, ["Seoul"], ["Twice"], False))

        history = page("100% was formed by TOP Media in 2012 and disbanded in 2016.")
        self.assertIsNotNone(formation_date_evidence(history, value_2012, ["100%"]))
        self.assertIsNone(formation_date_evidence(history, value_2016, ["100%"]))

    def test_country_evidence_uses_reviewed_names_and_demonyms(self):
        historical_place = page("Twice was formed in Silla.")
        aliases = ["South Korea", "Republic of Korea", "Silla"]
        self.assertIsNone(place_evidence(historical_place, aliases, ["Twice"], True))

        demonym = page("Twice is a South Korean girl group.")
        self.assertIsNotNone(place_evidence(demonym, aliases, ["Twice"], True))

    def test_membership_change_requires_an_unambiguous_group(self):
        self.assertIsNone(
            membership_evidence(
                page("A documentary about Twice said Jennie joined the group."),
                ["Jennie"],
                ["Twice"],
            )
        )
        self.assertIsNone(
            membership_evidence(
                page("Twice performed with another act before Jennie joined the group."),
                ["Jennie"],
                ["Twice"],
            )
        )
        direct = page("In 2016, Jennie joined Blackpink.")
        self.assertIsNotNone(membership_evidence(direct, ["Jennie"], ["Blackpink"]))
        named_member = page("Blackpink member Jennie left the group in 2025.")
        self.assertIsNotNone(
            membership_evidence(named_member, ["Jennie"], ["Blackpink"])
        )

    def test_member_list_accepts_short_stage_names(self):
        listed = page("2NE1 is a group. The group consists of Bom, Dara, CL, and Minzy.")
        for stage_name, full_name in (("Bom", "Park Bom"), ("CL", "Lee Chae-lin")):
            self.assertIsNotNone(
                membership_evidence(listed, [full_name, stage_name], ["2NE1"]),
                stage_name,
            )

    def test_short_name_outside_a_member_list_is_not_evidence(self):
        prose = page("2NE1 is a group. CL released a solo album that year.")
        self.assertIsNone(membership_evidence(prose, ["Lee Chae-lin", "CL"], ["2NE1"]))

    def test_one_letter_stage_name_is_accepted_as_an_item_of_a_member_list(self):
        for sentence, letter, subject in (
            # The BTS lead, revision 1376754986.
            (
                ("The band consists of Jin, Suga, J-Hope, RM, Jimin, V, and Jung Kook, "
                "who co-write or co-produce much of their material."),
                "V",
                "BTS",
            ),
            (
                ("The group consists of nine members: Sangyeon, Jacob, Younghoon, Hyunjae, "
                "Juyeon, Kevin, Q, Sunwoo, and Eric."),
                "Q",
                "The Boyz",
            ),
            ("The group is composed of six members: Sumin, Sieun, Isa, Seeun, Yoon, and J.", "J", "STAYC"),
        ):
            with self.subTest(letter=letter):
                listed = page(sentence)
                evidence = membership_evidence(listed, ["Full Name", letter], [subject])
                self.assertIsNotNone(evidence)
                start, end = map(int, evidence.locator.split("#extract[")[1].rstrip("]").split(":"))
                self.assertEqual(listed.extract[start:end], letter)

    def test_one_letter_stage_name_is_not_evidence_outside_an_explicit_list(self):
        for text in (
            "V joined the group in 2013.",
            "BTS member V left the group.",
            "BTS is a band. V released a solo album that year.",
            "The group announced the addition of V and Jin.",
            # Not a whole item, or the only item.
            "The band consists of V.",
            "The band consists of Jin, Suga, and v.",
            "The band consists of Jin, V Lee, and RM.",
            "The band consists of Jin, V. Lee and RM.",
            # Letters that start a longer stage name.
            "The group consists of Minhyuk, Kihyun, and V.M, while Wonho left.",
            "The band has eight members: Bang Chan, Felix, Seungmin, and V.N. Woojin left in 2019.",
            "The group consists of Moos, Buffy and V.O. Their debut album was released in 2014.",
            "The quartet consists of members E:V, Sihyeon, Onda, and Aisha.",
        ):
            with self.subTest(text=text):
                self.assertIsNone(membership_evidence(page(text), ["V"], ["BTS", "The band"]))

    def test_one_letter_name_must_be_declared_for_the_person(self):
        listed = page("The band consists of Jin, Suga, J-Hope, RM, Jimin, V, and Jung Kook.")
        self.assertIsNone(membership_evidence(listed, ["Kim Tae-hyung"], ["BTS"]))

    def test_formed_by_does_not_prove_record_label(self):
        formed = page("Twice was formed by JYP Entertainment in 2015.")
        self.assertIsNone(
            record_label_evidence(formed, ["JYP Entertainment"], ["Twice"])
        )
        signed = page("Twice signed with Warner Music Japan in 2017.")
        self.assertIsNotNone(
            record_label_evidence(signed, ["Warner Music Japan"], ["Twice"])
        )

    def test_adversarial_relation_contexts_are_rejected(self):
        date = TimeValue("2015", 9, GREGORIAN_CALENDAR)
        self.assertIsNone(
            formation_date_evidence(
                page("Twice disbanded in 2015 after its agency was founded in 2010."),
                date,
                ["Twice"],
            )
        )
        self.assertIsNone(
            formation_date_evidence(
                page("Twice's agency was founded in 2015."), date, ["Twice"]
            )
        )
        self.assertIsNone(
            record_label_evidence(
                page("Twice member Mina was a trainee under JYP Entertainment."),
                ["JYP Entertainment"],
                ["Twice"],
            )
        )
        self.assertIsNone(
            place_evidence(
                page("Twice is headquartered in Seoul and toured North Korea."),
                ["Seoul", "North Korea"],
                ["Twice"],
                False,
            )
        )
        self.assertIsNone(
            membership_evidence(
                page("Twice collaborated with Sunmi. Nayeon appeared on the next song."),
                ["Sunmi", "Nayeon"],
                ["Twice"],
            )
        )
        self.assertIsNone(
            genre_evidence(
                page("Twice was compared with rock groups and challenged K-pop stereotypes."),
                ["rock", "K-pop"],
                ["Twice"],
            )
        )

    def test_dependent_clause_cannot_supply_fact_value(self):
        date = TimeValue("2015", 9, GREGORIAN_CALENDAR)
        self.assertIsNone(
            formation_date_evidence(
                page("Twice was formed by a producer who moved to Seoul in 2015."),
                date,
                ["Twice"],
            )
        )
        # Relative pronoun outside the parenthesis (between verb and date) still blocks.
        self.assertIsNone(
            formation_date_evidence(
                page(
                    "Twice (a name fans chose) was formed by a producer "
                    "who moved to Seoul in 2015."
                ),
                date,
                ["Twice"],
            )
        )
        self.assertIsNone(
            place_evidence(
                page("Twice was formed by a producer who lived in Seoul."),
                ["Seoul"],
                ["Twice"],
                False,
            )
        )
        self.assertIsNone(
            place_evidence(
                page(
                    "Twice appeared in a documentary that was a South Korean "
                    "girl group story."
                ),
                ["South Korea"],
                ["Twice"],
                True,
            )
        )
        self.assertIsNone(
            genre_evidence(
                page("Twice appeared in a documentary that was a rock group story."),
                ["rock"],
                ["Twice"],
            )
        )
        self.assertIsNone(
            genre_evidence(
                page("Twice appeared in a documentary that discussed genres including rock."),
                ["rock"],
                ["Twice"],
            )
        )
        self.assertIsNone(
            record_label_evidence(
                page("Twice appeared in a documentary that signed with JYP Entertainment."),
                ["JYP Entertainment"],
                ["Twice"],
            )
        )
        self.assertIsNone(
            membership_evidence(
                page("Twice manager Mina joined the group."),
                ["Mina"],
                ["Twice"],
            )
        )
        self.assertIsNone(
            membership_evidence(
                page("Twice staff consists of Mina and Dahyun."),
                ["Mina"],
                ["Twice"],
            )
        )
        self.assertIsNone(
            record_label_evidence(
                page("Twice producer Mina signed with JYP Entertainment."),
                ["JYP Entertainment"],
                ["Twice"],
            )
        )

    def test_editorial_fixture_has_no_false_positive(self):
        self.maxDiff = None
        fixture = json.loads(EDITORIAL_FIXTURE.read_text(encoding="utf-8"))
        pages = fixture["pages"]
        self.assertEqual(len(fixture["cases"]), 273)
        label_counts = {
            label: sum(case["label"] == label for case in fixture["cases"])
            for label in {"proves", "does_not_prove"}
        }
        self.assertEqual(
            label_counts,
            {"proves": 135, "does_not_prove": 138},
        )
        false_positives = []
        false_negatives = []
        for case in fixture["cases"]:
            source = pages[case["group"]]
            evidence_page = WikipediaPage(
                source_revision_id=1,
                language="en",
                page_id=source["pageid"],
                revision_id=source["revid"],
                extract=source["extract"],
                title=source["title"],
            )
            raw_time = case["time"]
            value_time = (
                TimeValue(raw_time["value"], raw_time["precision"], GREGORIAN_CALENDAR)
                if raw_time
                else None
            )
            found = text_evidence(
                case["predicate"],
                evidence_page,
                case["subject_names"],
                case["value_names"],
                value_time,
            )
            if found and case["label"] == "does_not_prove":
                false_positives.append(case["id"])
            if not found and case["label"] == "proves":
                false_negatives.append(case["id"])
        self.assertEqual(false_positives, [])
        self.assertEqual(
            false_negatives,
            [
                "Q485884$0bbe1d14-4649-5348-7f48-5308fa1f84d5",
                "Q485884$6b166e50-4dc5-ad27-d30c-1af4424efd82",
                "Q171885$7B17891F-D1F7-43C8-94FA-1D66D1C466F7",
                "Q389067$51885389-4c4d-7a1e-4084-39443bd244b7",
                "Q389067$25f0ff83-4d0a-3ac1-8fa1-7e780b27440d",
                "Q389067$d805866e-4cde-f46f-6e99-9170a059c051",
                "Q389067$359a2040-4e0b-252a-3dc7-73486ca87487",
                "Q389067$933c3994-4436-5233-565b-bf9275e03a2a",
                "Q389067$6c21b6dd-470a-5503-8a73-c9a835f348a9",
                "Q389067$f9ac8b3a-48ec-9c2e-0637-67ffad1250f6",
                "Q389067$cb714b87-4dc8-828a-7697-8f321c3fd2af",
                "Q5299644$5451f09c-423e-9ea5-9a40-60f763ef1a54",
                "Q492271$b9f70c2a-431e-616c-2ee1-a9f101c50812",
                "Q10846022$4c4591ed-4401-bbfd-5864-15504b8fae34",
                "Q10846022$D57FA2DC-34FE-4B84-AA42-AB37C3FBD3A4",
                "Q10728972$a28c762d-4169-3632-8954-ed314e8f6236",
                "Q16935427$F5549980-5AC1-49FC-83A5-90F28E08EDF9",
                "Q30599348$A6ADE58B-C6B0-49D4-9C21-5D9C1A1F9105",
                "Q18697707$01679e02-4905-a93b-ef21-039d8b54c07f",
                "Q486196$6db461e6-4737-a199-58b3-5f1e59a8653b",
                "Q488725$03103157-4213-fc6d-0131-33de60ec492b",
                "Q489006$1382df34-4574-2531-6c49-a4f06a94d11a",
                "Q491515$aeb097f0-4a53-3323-a7d2-4183a1d62b16",
                "Q492691$62b26e91-49c1-3bc5-966e-faa9da81282a",
                "Q492767$9c3a9c16-4832-fa4b-200e-ff910c01d89a",
                "Q596923$b1c364f5-4fe3-964c-cab3-efe354d2321d",
                "Q7302004$c19f17a0-42c1-83ef-e8f3-a89ffa9c91ba",
                "Q7674722$bf0d740a-4bae-f692-1b73-8ab7e2c3e3e6",
                "Q7694067$30A35569-8C62-40EE-8EE7-7B35A707A4DD",
                "Q9205048$DE0B08D2-6961-4C58-B690-67B61262F24E",
            ],
        )


class InfoboxEvidenceTest(unittest.TestCase):
    WIKITEXT = (
        "{{Infobox musical artist\n"
        "| name = Alpha\n"
        "| label = {{hlist|[[JYP Entertainment|JYP]]|Studio J}}\n"
        "| current_members = {{flatlist|\n* [[Im Na-yeon|Nayeon]]\n* Momo\n}}\n"
        "| past_members = Sunmi (2007–2010)<ref>x</ref>\n"
        "}}\n'''Alpha''' is a group."
    )

    def page(self, wikitext=WIKITEXT, extract="Alpha is a group."):
        return WikipediaPage(7, "en", 11, 22, extract, "Alpha", wikitext)

    def test_label_listed_in_the_infobox_is_evidence(self):
        item = infobox_evidence(self.page(), INFOBOX_LABEL_FIELDS, ["JYP Entertainment"])
        start = self.WIKITEXT.index("[[JYP Entertainment|JYP]]")
        end = start + len("[[JYP Entertainment|JYP]]")
        self.assertEqual(item.locator, f"wikipedia:en:pageid=11:revid=22#wikitext[{start}:{end}]")
        self.assertEqual(item.snippet, "label = [[JYP Entertainment|JYP]]")
        self.assertEqual(item.evidence_type, "wikipedia_revision")
        self.assertEqual(item.source_revision_id, 7)
        self.assertEqual(item.source_key, "wikipedia:en")

    def test_current_and_past_members_are_evidence(self):
        nayeon = infobox_evidence(self.page(), INFOBOX_MEMBER_FIELDS, ["Im Nayeon", "Nayeon"])
        sunmi = infobox_evidence(self.page(), INFOBOX_MEMBER_FIELDS, ["Lee Sunmi", "Sunmi"])
        self.assertEqual(nayeon.snippet, "current_members = [[Im Na-yeon|Nayeon]]")
        self.assertEqual(sunmi.snippet, "past_members = Sunmi (2007–2010)<ref>x</ref>")

    def test_name_inside_a_longer_item_is_not_evidence(self):
        self.assertIsNone(infobox_evidence(self.page(), INFOBOX_LABEL_FIELDS, ["Studio"]))
        self.assertIsNone(infobox_evidence(self.page(), INFOBOX_LABEL_FIELDS, ["Entertainment"]))

    def test_value_in_another_field_is_not_evidence(self):
        self.assertIsNone(infobox_evidence(self.page(), INFOBOX_LABEL_FIELDS, ["Momo"]))
        self.assertIsNone(infobox_evidence(self.page(), INFOBOX_MEMBER_FIELDS, ["Studio J"]))

    def test_page_without_wikitext_has_no_infobox_evidence(self):
        self.assertIsNone(infobox_evidence(self.page(wikitext=""), INFOBOX_LABEL_FIELDS, ["Studio J"]))

    def test_text_evidence_prefers_the_extract_and_falls_back_to_the_infobox(self):
        extract = "Alpha is a South Korean girl group signed to Studio J."
        from_extract = text_evidence("record_label", self.page(extract=extract), ["Alpha"], ["Studio J"])
        from_infobox = text_evidence("record_label", self.page(), ["Alpha"], ["Studio J"])
        self.assertIn("#extract[", from_extract.locator)
        self.assertIn("#wikitext[", from_infobox.locator)
        member = text_evidence("member_of", self.page(), ["Alpha"], ["Momo"])
        self.assertEqual(member.snippet, "current_members = Momo")

    def test_infobox_is_not_used_for_formation_or_genre(self):
        wikitext = "{{Infobox musical artist\n| years_active = 2015–present\n| genre = K-pop\n}}"
        page = self.page(wikitext=wikitext)
        time = TimeValue("2015-10-20", 11, GREGORIAN_CALENDAR)
        self.assertIsNone(text_evidence("formed_on", page, ["Alpha"], [], time))
        self.assertIsNone(text_evidence("genre", page, ["Alpha"], ["K-pop"]))


class SourcePolicyTest(unittest.TestCase):
    def test_real_sample_coverage_matches_versioned_policy(self):
        fixture = json.loads(SOURCE_COVERAGE_FIXTURE.read_text(encoding="utf-8"))
        self.assertEqual(fixture["sample"]["groups_processed"], 30)
        self.assertEqual(
            {
                item["source_key"]: classify_source(item["source_key"])
                for item in fixture["sources"]
            },
            {item["source_key"]: item["status"] for item in fixture["sources"]},
        )

    def test_known_unreliable_sources_are_rejected(self):
        keys = {
            "wikidata:Q3561957",
            "wikidata:Q37312",
            "wikidata:Q504063",
            "wikidata:Q14005",
            "domain:discogs.com",
            "domain:musicbrainz.org",
            "domain:famousbirthdays.com",
            "domain:pantheon.world",
            "domain:kprofiles.com",
            "domain:kpopsingers.com",
            "domain:wikipedia.org",
            "domain:wikidata.org",
            "domain:wikimedia.org",
        }
        self.assertEqual({classify_source(key) for key in keys}, {UNRELIABLE})

    def test_reviewed_official_and_editorial_sources_are_accepted(self):
        keys = {
            "domain:jype.com",
            "domain:smtown.com",
            "domain:starship-ent.com",
            "domain:ador.world",
            "domain:woolliment.com",
            "domain:yna.co.kr",
            "domain:billboard.com",
            "domain:circlechart.kr",
        }
        self.assertEqual({classify_source(key) for key in keys}, {RELIABLE})

    def test_all_reliable_sources_classify_as_reliable(self):
        for key in RELIABLE_SOURCES:
            self.assertEqual(classify_source(key), RELIABLE, f"{key} did not classify as RELIABLE")

    def test_unknown_source_is_not_eligible(self):
        self.assertEqual(classify_source("domain:example.net"), UNREVIEWED)

    def test_p854_uses_registrable_domain(self):
        self.assertEqual(
            registrable_domain("https://newsroom.jype.com/path"), "jype.com"
        )
        self.assertEqual(
            registrable_domain("https://music.example.co.kr/path"), "example.co.kr"
        )
        self.assertEqual(registrable_domain("https://namu.wiki/page"), "namu.wiki")

    def test_p854_rejects_schemeless_urls_and_uncovered_suffixes(self):
        self.assertIsNone(registrable_domain("javascript://jype.com"))
        self.assertIsNone(registrable_domain("//jype.com"))
        self.assertIsNone(registrable_domain("https://example.co.in/path"))
        self.assertIsNone(registrable_domain("https://project.github.io/page"))
        self.assertIsNone(registrable_domain("https://127.0.0.1/page"))

    def test_domain_allowlist_cannot_bypass_suffix_validation(self):
        self.assertEqual(classify_source("domain:github.io"), UNREVIEWED)
        self.assertEqual(classify_source("domain:example.co.in"), UNREVIEWED)

    def test_p248_and_p854_are_normalized_before_assessment(self):
        raw = {
            "claims": {
                "P123": [
                    {
                        "id": "Q1$statement",
                        "rank": "normal",
                        "mainsnak": {
                            "snaktype": "value",
                            "datavalue": {
                                "type": "wikibase-entityid",
                                "value": {"id": "Q2"},
                            },
                        },
                        "references": [
                            {
                                "hash": "reference",
                                "snaks": {
                                    "P248": [
                                        {
                                            "snaktype": "value",
                                            "datavalue": {
                                                "type": "wikibase-entityid",
                                                "value": {"id": "Q37312"},
                                            },
                                        }
                                    ],
                                    "P854": [
                                        {
                                            "snaktype": "value",
                                            "datavalue": {
                                                "type": "string",
                                                "value": "https://www.imdb.com/name/nm1/",
                                            },
                                        }
                                    ],
                                },
                            }
                        ],
                    }
                ]
            }
        }
        parsed = parse_statements(raw, ["P123"])[0]
        self.assertEqual(
            parsed.references[0].source_keys,
            ("wikidata:Q37312", "domain:imdb.com"),
        )
        assessment = assess_references(parsed)
        self.assertEqual(assessment.evidence, ())
        self.assertEqual(assessment.rejection_reason, "unreliable_reference_source")

    def test_invalid_reference_origin_cannot_hide_behind_reliable_domain(self):
        raw = {
            "claims": {
                "P123": [
                    {
                        "id": "Q1$statement",
                        "rank": "normal",
                        "mainsnak": {
                            "snaktype": "value",
                            "datavalue": {
                                "type": "wikibase-entityid",
                                "value": {"id": "Q2"},
                            },
                        },
                        "references": [
                            {
                                "hash": "reference",
                                "snaks": {
                                    "P854": [
                                        {
                                            "snaktype": "value",
                                            "datavalue": {
                                                "type": "string",
                                                "value": "https://www.jype.com/artist",
                                            },
                                        },
                                        {
                                            "snaktype": "value",
                                            "datavalue": {
                                                "type": "string",
                                                "value": "//unknown.example/source",
                                            },
                                        },
                                    ]
                                },
                            }
                        ],
                    }
                ]
            }
        }
        parsed = parse_statements(raw, ["P123"])[0]
        self.assertEqual(
            parsed.references[0].source_keys,
            ("domain:jype.com", "invalid:P854"),
        )
        assessment = assess_references(parsed)
        self.assertEqual(assessment.evidence, ())
        self.assertEqual(assessment.rejection_reason, "unreviewed_reference_source")

def person_wikitext(**fields):
    body = "\n".join(f"| {name} = {value}" for name, value in fields.items())
    return "{{Infobox person\n| name = Someone\n" + body + "\n}}\nSomeone is a singer."


def person_page(qid, wikitext, **options):
    return WikipediaPage(
        90, "en", 5000, 6000, "", "Someone", wikitext, options.get("wikidata_id", qid),
        options.get("is_redirect", False),
    )


class PersonInfoboxValidationTest(unittest.TestCase):
    """born_on and born_in may be proved by the person's own page (ADR 027)."""

    def setUp(self):
        self.fixture = load_fixture()
        self.subjects = self.fixture["subject_profile"]

    def decide(self, qid, pages, predicate, names=None, group_pages=None):
        types = {qid: "person", "Q50412": "place", "Q8684": "place", RED_VELVET: "group"}
        context = ValidationContext(
            names={key: tuple(value) for key, value in (names or {}).items()},
            entity_types=types,
            group_pages=group_pages or {},
            person_pages=pages,
        )
        extracted = person_fact_candidates(qid, self.subjects[qid], {RED_VELVET})
        return decisions_by_predicate(validate_facts(extracted.candidates, context))[predicate]

    def test_infobox_date_proves_a_birth_date_without_a_reliable_reference(self):
        # Wendy's birth date cites only an unreliable source.
        pages = {WENDY: person_page(WENDY, person_wikitext(birth_date="{{birth date and age|1994|2|21}}"))}
        born = self.decide(WENDY, pages, "born_on")[0]
        self.assertEqual((born.status, born.reason), ("accepted", None))
        self.assertEqual(born.evidence[0].evidence_type, "wikipedia_revision")
        self.assertEqual(born.evidence[0].snippet, "birth_date = {{birth date and age|1994|2|21}}")
        self.assertTrue(born.evidence[0].locator.startswith("wikipedia:en:pageid=5000:revid=6000#wikitext["))
        self.assertEqual(born.evidence[0].source_revision_id, 90)
        self.assertIsNone(born.observed)

    def test_infobox_place_proves_a_birth_place_and_coarse_values_are_flagged(self):
        names = {"Q50412": ["Seongbuk District"]}
        exact = {WENDY: person_page(WENDY, person_wikitext(birth_place="[[Seongbuk District]], [[Seoul]]"))}
        born = self.decide(WENDY, exact, "born_in", names)[0]
        self.assertEqual((born.status, born.reason, born.flags), ("accepted", None, ()))
        coarse = {WENDY: person_page(WENDY, person_wikitext(birth_place="[[Jongno District]], [[Seongbuk District]]"))}
        born = self.decide(WENDY, coarse, "born_in", names)[0]
        self.assertEqual((born.status, born.flags), ("accepted", ("coarse_place",)))

    def test_a_divergence_is_rejected_with_its_reason_and_keeps_what_the_page_says(self):
        pages = {WENDY: person_page(WENDY, person_wikitext(birth_date="{{birth date and age|1994|2|22}}", birth_place="[[Seoul]], South Korea"))}
        names = {"Q50412": ["Seongbuk District"]}
        born_on = self.decide(WENDY, pages, "born_on")[0]
        self.assertEqual((born_on.status, born_on.reason), ("rejected", "wikipedia_value_differs"))
        self.assertEqual(born_on.evidence, ())
        self.assertEqual(born_on.observed.snippet, "birth_date = {{birth date and age|1994|2|22}}")
        born_in = self.decide(WENDY, pages, "born_in", names)[0]
        self.assertEqual((born_in.status, born_in.reason), ("rejected", "wikipedia_value_differs"))
        self.assertIn("[[Seoul]]", born_in.observed.snippet)

    def test_an_unreadable_field_is_rejected_as_ambiguous(self):
        pages = {WENDY: person_page(WENDY, person_wikitext(birth_date="February 1994"))}
        born = self.decide(WENDY, pages, "born_on")[0]
        self.assertEqual((born.status, born.reason), ("rejected", "wikipedia_value_ambiguous"))
        self.assertEqual(born.evidence, ())

    def test_without_a_usable_page_the_previous_reason_stays(self):
        wikitext = person_wikitext(birth_date="{{birth date and age|1994|2|21}}")
        cases = (
            ({}, "unreliable_reference_source"),
            ({WENDY: person_page(WENDY, person_wikitext(birth_date=""))}, "unreliable_reference_source"),
            ({WENDY: person_page(WENDY, wikitext, wikidata_id="Q999")}, "unreliable_reference_source"),
            ({WENDY: person_page(WENDY, wikitext, is_redirect=True)}, "unreliable_reference_source"),
            ({WENDY: person_page(WENDY, "{{Infobox album\n| birth_date = {{birth date|1994|2|21}}\n}}")}, "unreliable_reference_source"),
        )
        for pages, reason in cases:
            with self.subTest(pages):
                born = self.decide(WENDY, pages, "born_on")[0]
                self.assertEqual((born.status, born.reason, born.evidence), ("rejected", reason, ()))
        # Yeri's date has no usable reference at all.
        yeri = self.decide(YERI, {}, "born_on")[0]
        self.assertEqual((yeri.status, yeri.reason), ("rejected", "missing_evidence"))

    def test_a_reliable_reference_stays_ahead_of_a_divergent_infobox(self):
        # Nayeon's birth date cites a reliable source, so the page is not consulted.
        pages = {NAYEON: person_page(NAYEON, person_wikitext(birth_date="{{birth date and age|1990|1|1}}"))}
        born = self.decide(NAYEON, pages, "born_on")[0]
        self.assertEqual((born.status, born.reason), ("accepted", None))
        self.assertEqual(born.evidence[0].evidence_type, "wikidata_reference")
        self.assertIsNone(born.observed)

    def test_person_pages_serve_only_the_statements_the_context_allows(self):
        pages = {WENDY: person_page(WENDY, person_wikitext(birth_date="{{birth date and age|1994|2|21}}"))}
        extracted = person_fact_candidates(WENDY, self.subjects[WENDY], {RED_VELVET})
        statement_id = next(c for c in extracted.candidates if c.predicate == "born_on").statement.statement_id

        def born(allowed):
            context = ValidationContext(
                names={}, entity_types={WENDY: "person"}, group_pages={}, person_pages=pages,
                person_evidence_statements=allowed,
            )
            return decisions_by_predicate(validate_facts(extracted.candidates, context))["born_on"][0]

        self.assertEqual(born(None).status, "accepted")
        self.assertEqual(born(frozenset({statement_id})).status, "accepted")
        denied = born(frozenset())
        self.assertEqual((denied.status, denied.reason), ("rejected", "unreliable_reference_source"))
        self.assertEqual(denied.evidence, ())
        self.assertIsNone(denied.observed)

    def test_group_page_never_proves_a_person_attribute(self):
        group_page = WikipediaPage(
            1, "en", 10, 20, "Yeri (born March 5, 1999) was born in Seoul.", "Red Velvet",
            person_wikitext(birth_date="{{birth date and age|1999|3|5}}", birth_place="[[Seoul]]"),
            RED_VELVET,
        )
        born = self.decide(YERI, {}, "born_on", group_pages={YERI: group_page, RED_VELVET: group_page})[0]
        self.assertEqual((born.status, born.reason), ("rejected", "missing_evidence"))

    def test_a_divergence_is_not_kept_when_the_fact_is_not_rejected_for_it(self):
        entity = copy.deepcopy(self.subjects[WENDY])
        second = copy.deepcopy(statement(entity, "P569"))
        second["id"] = f"{WENDY}$other-birth-date"
        second["mainsnak"]["datavalue"]["value"]["time"] = "+1994-02-23T00:00:00Z"
        entity["claims"]["P569"].append(second)
        pages = {WENDY: person_page(WENDY, person_wikitext(birth_date="{{birth date and age|1994|2|21}}"))}
        context = ValidationContext(
            names={}, entity_types={WENDY: "person"}, group_pages={}, person_pages=pages
        )
        extracted = person_fact_candidates(WENDY, entity, {RED_VELVET})
        born = decisions_by_predicate(validate_facts(extracted.candidates, context))["born_on"]
        self.assertEqual([(d.status, d.reason) for d in born], [("conflict", "same_rank_values_differ")] * 2)
        self.assertEqual([d.observed for d in born], [None, None])


def formation_entity(statement_id, value, precision):
    """A Wikidata item with a single P571 that cites only P143."""
    day = value if precision == 11 else f"{value[:4]}-01-01"
    return {"claims": {"P571": [{
        "id": statement_id,
        "mainsnak": {
            "datatype": "time",
            "datavalue": {"type": "time", "value": {
                "after": 0, "before": 0, "calendarmodel": GREGORIAN_CALENDAR,
                "precision": precision, "time": f"+{day}T00:00:00Z", "timezone": 0,
            }},
            "property": "P571",
            "snaktype": "value",
        },
        "rank": "normal",
        "references": [{"hash": "p143", "snaks": {"P143": [{
            "datatype": "wikibase-item", "property": "P143", "snaktype": "value",
            "datavalue": {"type": "wikibase-entityid", "value": {"entity-type": "item", "id": "Q328"}},
        }]}, "snaks-order": ["P143"]}],
        "type": "statement",
    }]}}


class FormationCategoryTest(unittest.TestCase):
    """"Musical groups established in YYYY" proves only a year-precision P571 (ADR 029)."""

    CASES: ClassVar[dict[str, dict]] = {
        case["name"]: case
        for case in json.loads(FORMATION_CATEGORY_FIXTURE.read_text(encoding="utf-8"))["cases"]
    }

    def page(self, case, wikitext=None):
        if wikitext is None:
            wikitext = " " * case["excerpt_offset"] + case["wikitext_excerpt"]
        return WikipediaPage(
            3, "en", case["page_id"], case["revision_id"], case["extract_sentence"],
            case["title"], wikitext,
        )

    def decide(self, case, page=None):
        entity = formation_entity(case["statement_id"], case["p571_value"], case["p571_precision"])
        candidates = group_fact_candidates(case["qid"], entity).candidates
        context = ValidationContext(
            names={case["qid"]: (case["name"],)},
            entity_types={case["qid"]: "group"},
            group_pages={case["qid"]: page or self.page(case)},
        )
        (decision,) = validate_facts(candidates, context)
        return decision

    def locator(self, case):
        start = case["excerpt_offset"]
        end = start + len(case["wikitext_excerpt"])
        return (
            f"wikipedia:en:pageid={case['page_id']}:revid={case['revision_id']}"
            f"#wikitext[{start}:{end}]"
        )

    def test_fixed_revisions_prove_the_year_with_the_category(self):
        for name in ("BigBang", "Got7", "Wonder Girls"):
            case = self.CASES[name]
            with self.subTest(name):
                self.assertEqual(case["expected"], "accepted")
                decision = self.decide(case)
                self.assertEqual((decision.status, decision.reason), ("accepted", None))
                (item,) = decision.evidence
                self.assertEqual(item.locator, self.locator(case))
                self.assertEqual(item.snippet, case["wikitext_excerpt"])
                self.assertEqual(item.evidence_type, "wikipedia_revision")
                self.assertEqual(item.source_revision_id, 3)
                # Without the category the same revision proves nothing.
                bare = self.decide(case, self.page(case, wikitext=""))
                self.assertEqual((bare.status, bare.reason), ("rejected", "missing_evidence"))

    def test_a_category_with_another_year_rejects_the_fact_with_its_own_reason(self):
        for name in ("2NB", "Dreamcatcher"):
            case = self.CASES[name]
            with self.subTest(name):
                decision = self.decide(case)
                self.assertEqual(
                    (decision.status, decision.reason),
                    ("rejected", "formation_category_year_differs"),
                )
                self.assertEqual(decision.evidence, ())
                self.assertEqual(decision.observed.locator, self.locator(case))
                self.assertEqual(decision.observed.snippet, case["wikitext_excerpt"])

    def test_a_divergent_category_vetoes_a_formation_sentence_of_the_same_revision(self):
        # 2NB's summary says 2006, as P571 does; its category says 2008.
        case = self.CASES["2NB"]
        page = self.page(case)
        self.assertIsNotNone(formation_date_evidence(page, TimeValue("2006", 9, GREGORIAN_CALENDAR), ["2NB"]))
        self.assertEqual(self.decide(case).reason, "formation_category_year_differs")

    def test_month_or_day_precision_is_not_proved_by_the_category(self):
        itzy = self.CASES["Itzy"]
        self.assertEqual(itzy["wikitext_excerpt"], "[[Category:Musical groups established in 2019]]")
        decision = self.decide(itzy)
        self.assertEqual((decision.status, decision.reason), ("rejected", "missing_evidence"))
        month = TimeValue("2019-02", 10, GREGORIAN_CALENDAR)
        self.assertIsNone(formation_category_check(self.page(itzy), month).evidence)

    def test_only_literal_categories_outside_comments_count(self):
        year = TimeValue("2006", 9, GREGORIAN_CALENDAR)
        case = self.CASES["BigBang"]
        cases = {
            "<!-- [[Category:Musical groups established in 2006]] -->": (False, False),
            "<!-- [[Category:Musical groups established in 2008]] -->": (False, False),
            "[[Category:Musical groups established in 2006|BigBang]]": (True, False),
            "[[category:musical groups established in 2006]]": (True, False),
            "[[Category:Musical groups established in 2006]]\n[[Category:Musical groups established in 2008]]": (False, True),
            "[[Category:Musical groups disestablished in 2018]]": (False, False),
            "Category:Musical groups established in 2006": (False, False),
        }
        for wikitext, (proves, differs) in cases.items():
            with self.subTest(wikitext):
                check = formation_category_check(self.page(case, wikitext), year)
                self.assertEqual((check.evidence is not None, check.observed is not None), (proves, differs))


class FormationFalseNegativeRegressionTests(unittest.TestCase):
    """Fixed-revision summaries that text-evidence-v9 wrongly refused."""

    CASES: ClassVar[dict[str, dict]] = {
        case["name"]: case
        for case in json.loads(FORMATION_FALSE_NEGATIVE_FIXTURE.read_text())["cases"]
    }

    def test_fixed_revisions_prove_formation_year(self):
        for name, case in self.CASES.items():
            with self.subTest(name=name, revision_id=case["revision_id"]):
                digest = hashlib.sha256(case["extract"].encode()).hexdigest()
                self.assertEqual(digest, case["extract_sha256"])
                value = TimeValue(
                    case["p571_value"], case["p571_precision"], GREGORIAN_CALENDAR
                )
                wiki_page = WikipediaPage(
                    case["revision_id"],
                    "en",
                    case["page_id"],
                    case["revision_id"],
                    case["extract"],
                    case["title"],
                )
                evidence = formation_date_evidence(
                    wiki_page, value, [case["name"], case["title"]]
                )
                self.assertIsNotNone(evidence)
                self.assertIn(f"revid={case['revision_id']}", evidence.locator)
                start, end = map(
                    int, evidence.locator.split("#extract[")[1].rstrip("]").split(":")
                )
                self.assertEqual(case["extract"][start:end], case["p571_value"])

    def test_parenthetical_gloss_which_does_not_shift_formation_subject(self):
        """Acceptance that depends on ignoring who/which/that/whose inside parentheses."""
        date = TimeValue("2015", 9, GREGORIAN_CALENDAR)
        evidence = formation_date_evidence(
            page("Twice (a name which fans chose) was formed in 2015."),
            date,
            ["Twice"],
        )
        self.assertIsNotNone(evidence)

    def test_hyphenated_role_member_still_shifts_formation_subject(self):
        """Only number words are a headcount; other "<word>-member" Name still refuse."""
        date = TimeValue("2015", 9, GREGORIAN_CALENDAR)
        for sentence in (
            "Twice founding-member Jihyo founded a studio in 2015.",
            "Twice co-member Jihyo founded a studio in 2015.",
            "Twice original-member Jihyo founded a studio in 2015.",
            "Twice former-member Jihyo founded a studio in 2015.",
        ):
            with self.subTest(sentence=sentence):
                self.assertIsNone(
                    formation_date_evidence(page(sentence), date, ["Twice"])
                )

    def test_hyphenated_headcount_beyond_twelve_still_counts_as_adjective(self):
        date = TimeValue("2015", 9, GREGORIAN_CALENDAR)
        evidence = formation_date_evidence(
            page(
                "Seventeen is a thirteen-member South Korean boy band "
                "formed by Pledis Entertainment in 2015."
            ),
            date,
            ["Seventeen"],
        )
        self.assertIsNotNone(evidence)
        self.assertIsNone(
            formation_date_evidence(
                page("Seventeen member The8 founded a studio in 2015."),
                date,
                ["Seventeen"],
            )
        )

    def test_named_member_and_real_dependent_clause_still_block(self):
        date = TimeValue("2015", 9, GREGORIAN_CALENDAR)
        self.assertIsNone(
            formation_date_evidence(
                page("Twice member Mina created a charity in 2015 in Seoul."),
                date,
                ["Twice"],
            )
        )
        self.assertIsNone(
            formation_date_evidence(
                page("Twice was formed by a producer who moved to Seoul in 2015."),
                date,
                ["Twice"],
            )
        )
        self.assertIsNone(
            formation_date_evidence(
                page("Blackpink ex-member Jennie founded a label in 2015."),
                date,
                ["Blackpink"],
            )
        )

    def test_parenthetical_content_still_feeds_non_dependent_blockers(self):
        """Parentheses are stripped only for who/which/that/whose (ADR 046)."""
        date = TimeValue("2015", 9, GREGORIAN_CALENDAR)
        for sentence in (
            "Twice (a documentary) was created in 2015.",
            "Twice (the film) was created in 2015 by a director.",
            "Twice (member Mina) created a charity in 2015.",
            "Twice (whose producer Park) founded a charity in 2015.",
        ):
            with self.subTest(sentence=sentence):
                self.assertIsNone(
                    formation_date_evidence(page(sentence), date, ["Twice"])
                )
        self.assertIsNone(
            genre_evidence(
                page(
                    "Twice (a song by the producer who is a rock musician) "
                    "is a hip hop group."
                ),
                ["hip hop"],
                ["Twice"],
            )
        )


if __name__ == "__main__":
    unittest.main()
