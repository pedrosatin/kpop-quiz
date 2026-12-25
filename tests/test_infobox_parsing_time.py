"""Time limits and single-read checks for group infobox and markup parsing."""

import time
import unittest
from unittest import mock

from kpop_scraping import evidence
from kpop_scraping.evidence import (
    INFOBOX_LABEL_FIELDS,
    INFOBOX_MEMBER_FIELDS,
    WikipediaPage,
    _strip_parentheticals,
    infobox_evidence,
)
from kpop_scraping.facts import group_fact_candidates, person_fact_candidates
from kpop_scraping.infobox import (
    _item_names,
    _split_top_level,
    first_infobox_fields,
)
from kpop_scraping.person_evidence import _mask
from kpop_scraping.photo_pool import strip_html_markup
from kpop_scraping.validation import ACCEPTED, REJECTED, ValidationContext, validate_facts

LIMIT_SECONDS = 1.0
GROUP = "Q1"


def repeat_to(token: str, size: int) -> str:
    return (token * ((size // len(token)) + 1))[:size]


def item_statement(statement_id: str, prop: str, target_id: str) -> dict:
    return {
        "id": statement_id,
        "rank": "normal",
        "type": "statement",
        "mainsnak": {
            "property": prop,
            "snaktype": "value",
            "datatype": "wikibase-item",
            "datavalue": {"type": "wikibase-entityid", "value": {"id": target_id}},
        },
        "qualifiers": {},
        "references": [],
    }


class GroupInfoboxTimeLimitTest(unittest.TestCase):
    def timed(self, call):
        start = time.process_time()
        result = call()
        self.assertLess(time.process_time() - start, LIMIT_SECONDS)
        return result

    def test_unclosed_markup_in_group_infobox_stays_linear(self):
        size = 100_000
        for token in ("<ref ", "<ref>", "<!--", "<nowiki>", "<a "):
            payload = repeat_to(token, size)
            wikitext = (
                "{{Infobox musical artist\n"
                "| current_members = " + payload + "\n"
                "}}\n"
            )
            page = WikipediaPage(1, "en", 1, 1, "", "Group", wikitext)
            with self.subTest(token=token):
                found = self.timed(
                    lambda page=page: infobox_evidence(
                        page, INFOBOX_MEMBER_FIELDS, ["Alice"]
                    )
                )
                self.assertIsNone(found)

    def test_trailing_spaces_and_repeated_refs_stay_linear(self):
        spaced = "[[Alice]]" + " " * 50_000 + "x"
        self.assertEqual(self.timed(lambda: _item_names(spaced)), ())
        refs = "<ref>a</ref>" * 8_500
        self.assertEqual(
            self.timed(lambda: _split_top_level(refs, 0, len(refs), "|")),
            [(0, len(refs))],
        )

    def test_commons_html_and_nested_parentheticals_stay_linear(self):
        unclosed_tags = "<a " * 34_000
        self.assertEqual(
            self.timed(lambda: strip_html_markup(unclosed_tags)),
            unclosed_tags.strip(),
        )
        nested = "(" * 15_000 + ")" * 15_000
        self.assertEqual(self.timed(lambda: _strip_parentheticals(nested)), " ")


class GroupPageSingleReadTest(unittest.TestCase):
    def test_group_page_with_eight_members_and_labels_is_parsed_once(self):
        members = [f"Q{10 + idx}" for idx in range(8)]
        missing_member = "Q99"
        labels = ["Q50", "Q51"]
        wikitext = (
            "{{Infobox musical artist\n"
            "| name = Octet\n"
            "| label = {{hlist|[[Alpha Records]]|[[Beta Records]]}}\n"
            "| current_members = {{flatlist|\n"
            + "".join(f"* [[Member {idx}]]\n" for idx in range(8))
            + "}}\n"
            "}}\n"
        )
        page = WikipediaPage(1, "en", 100, 200, "Octet is a group.", "Octet", wikitext)

        group_claims = {
            "P527": [
                item_statement(f"{GROUP}$m{idx}", "P527", qid)
                for idx, qid in enumerate([*members, missing_member])
            ],
            "P264": [
                item_statement(f"{GROUP}$l{idx}", "P264", qid)
                for idx, qid in enumerate(labels)
            ],
        }
        candidates = list(group_fact_candidates(GROUP, {"claims": group_claims}).candidates)
        for idx, qid in enumerate(members):
            person_claims = {"P463": [item_statement(f"{qid}$g{idx}", "P463", GROUP)]}
            candidates.extend(
                person_fact_candidates(qid, {"claims": person_claims}, {GROUP}).candidates
            )

        names = {
            GROUP: ("Octet",),
            **{qid: (f"Member {idx}",) for idx, qid in enumerate(members)},
            missing_member: ("Ghost Member",),
            "Q50": ("Alpha Records",),
            "Q51": ("Beta Records",),
        }
        entity_types = {
            GROUP: "group",
            **{qid: "person" for qid in [*members, missing_member]},
            "Q50": "organization",
            "Q51": "organization",
        }
        context = ValidationContext(
            names=names,
            entity_types=entity_types,
            group_pages={GROUP: page},
        )

        field_calls: list[int] = []
        item_calls: list[tuple[int, int]] = []
        real_fields = evidence.infobox_fields
        real_items = evidence.field_items

        def spy_fields(text):
            field_calls.append(len(text))
            return real_fields(text)

        def spy_items(text, span, *args, **kwargs):
            item_calls.append(span)
            return real_items(text, span, *args, **kwargs)

        with (
            mock.patch.object(evidence, "infobox_fields", spy_fields),
            mock.patch.object(evidence, "field_items", spy_items),
        ):
            decisions = validate_facts(candidates, context)

        self.assertEqual(len(field_calls), 1)
        self.assertEqual(len(item_calls), len(set(item_calls)))

        by_id = {d.candidate.statement.statement_id: d for d in decisions}
        for idx in range(8):
            self.assertEqual(by_id[f"{GROUP}$m{idx}"].status, ACCEPTED)
            self.assertEqual(by_id[f"{members[idx]}$g{idx}"].status, ACCEPTED)
        self.assertEqual(by_id[f"{GROUP}$m8"].status, REJECTED)
        self.assertEqual(by_id[f"{GROUP}$m8"].reason, "missing_evidence")
        for idx, qid in enumerate(labels):
            self.assertEqual(by_id[f"{GROUP}$l{idx}"].status, ACCEPTED)
            direct = infobox_evidence(page, INFOBOX_LABEL_FIELDS, names[qid])
            self.assertEqual(by_id[f"{GROUP}$l{idx}"].evidence, (direct,))


class MarkupEquivalenceTest(unittest.TestCase):
    def test_mixed_closed_unclosed_and_self_closing_markup(self):
        self.assertEqual(_item_names('[[Alice]]<REF name="x" /> <ref>c</ref>'), ("Alice",))
        self.assertEqual(_item_names('[[Alice]]<ref name="a/b"/>'), ("Alice",))
        self.assertEqual(_item_names('[[Alice]]<ref name="a/b"/>B</ref>'), ("Alice",))
        self.assertEqual(_item_names("[[Alice]]<ref>open<ref name=x/>"), ())
        self.assertEqual(_item_names("[[Alice]]<!-- c -->"), ("Alice",))
        self.assertEqual(_item_names("[[Alice]]<BR/><a href=x></a>"), ("Alice",))
        self.assertEqual(
            set(
                first_infobox_fields(
                    "<nowiki>x<!-- {{Infobox television|a=1}} -->\n{{Infobox person|name=A}}",
                    frozenset({"person"}),
                )
            ),
            {"name"},
        )
        self.assertEqual(
            _mask("<ref>a<!-- b -->c"),
            "     a          c",
        )
        self.assertEqual(_item_names("Seoul (city)  "), ("Seoul",))
        self.assertEqual(_item_names("Seoul (a (b))"), ("Seoul (a (b))",))
        self.assertEqual(strip_html_markup("<> <b>Name</b> <a "), "<> Name <a")
        self.assertEqual(_strip_parentheticals("a (b (c) d) e"), "a   e")
        self.assertEqual(_strip_parentheticals("a (b (c) d"), "a (b   d")


if __name__ == "__main__":
    unittest.main()
