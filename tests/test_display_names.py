from __future__ import annotations

import unittest

from kpop_scraping.display_names import (
    GROUP_SHORT_DISPLAY,
    group_display_labels,
    has_zero_width,
    strip_zero_width,
)
from kpop_scraping.quiz_models import Entity


def group(
    qid: str,
    canonical: str,
    *,
    pt: str | None = None,
    en: str | None = None,
) -> Entity:
    names: dict[str, str] = {}
    if pt is not None:
        names["pt"] = pt
    if en is not None:
        names["en"] = en
    return Entity(
        wikidata_id=qid,
        entity_type="group",
        canonical_name=canonical,
        names=names,
    )


class DisplayNamesTests(unittest.TestCase):
    def test_akmu_bigbang_and_gidle_match_in_pt_and_en(self) -> None:
        cases = (
            ("Q10728972", "AKMU", "Akdong Musician", "AKMU", "AKMU"),
            ("Q282104", "BigBang", "Big Bang", "BigBang", "BIGBANG"),
            ("Q51885404", "I-dle", "I-dle", "I-dle", "(G)I-DLE"),
        )
        for qid, canonical, pt, en, expected in cases:
            with self.subTest(qid=qid):
                labels = group_display_labels(group(qid, canonical, pt=pt, en=en))
                self.assertEqual(labels["pt-BR"], expected)
                self.assertEqual(labels["en"], expected)
                self.assertEqual(labels["pt-BR"], labels["en"])

    def test_short_display_entries_cite_pinned_evidence(self) -> None:
        for qid, entry in GROUP_SHORT_DISPLAY.items():
            with self.subTest(qid=qid):
                self.assertRegex(qid, r"^Q[1-9][0-9]*$")
                self.assertIsInstance(entry["display"], str)
                self.assertTrue(entry["display"])
                evidence = entry["evidence"]
                self.assertIsInstance(evidence, tuple)
                self.assertGreater(len(evidence), 0)
                for item in evidence:
                    self.assertIn("revid=", str(item["locator"]))
                    self.assertTrue(str(item["source_url"]).startswith("https://"))

    def test_strip_zero_width_removes_the_four_format_characters(self) -> None:
        dirty = "F.CUZ\u200b\u200c\u200d\ufeff"
        self.assertTrue(has_zero_width(dirty))
        self.assertEqual(strip_zero_width(dirty), "F.CUZ")
        self.assertFalse(has_zero_width(strip_zero_width(dirty)))

    def test_published_labels_never_keep_zero_width_characters(self) -> None:
        entity = group(
            "Q1",
            "Super Junior-L.S.S.\u200b",
            pt="Super Junior-L.S.S.\u200c",
            en="Super Junior-L.S.S.\ufeff",
        )
        labels = group_display_labels(entity)
        for locale, value in labels.items():
            with self.subTest(locale=locale):
                self.assertFalse(has_zero_width(value), repr(value))
                self.assertEqual(value, "Super Junior-L.S.S.")

    def test_groups_without_short_form_keep_locale_labels_after_cleanup(self) -> None:
        labels = group_display_labels(
            group("Q21480414", "TWICE", pt="TWICE\u200b", en="TWICE")
        )
        self.assertEqual(labels, {"pt-BR": "TWICE", "en": "TWICE"})

    def test_canonical_group_display_skips_locale_disambiguators(self) -> None:
        from kpop_scraping.display_names import canonical_group_display

        winner = group("Q15116397", "Winner", pt="Winner (banda)", en="Winner")
        akmu = group("Q10728972", "AKMU", pt="Akdong Musician", en="AKMU")
        self.assertEqual(canonical_group_display(winner), "Winner")
        self.assertEqual(canonical_group_display(akmu), "AKMU")

    def test_grid_candidate_keeps_overridden_source_name_as_search_alias(self) -> None:
        from kpop_scraping.grid_generator import _candidate_payload

        akmu = group("Q10728972", "AKMU", pt="Akdong Musician", en="AKMU")
        payload = _candidate_payload(akmu)
        self.assertEqual(payload["names"], {"pt-BR": "AKMU", "en": "AKMU"})
        self.assertIn("Akdong Musician", payload["aliases"])

    def test_python_short_display_matches_web_overrides(self) -> None:
        import json
        from pathlib import Path

        web_overrides_path = (
            Path(__file__).resolve().parents[1]
            / "web"
            / "src"
            / "data"
            / "display-label-overrides.json"
        )
        web_overrides = json.loads(web_overrides_path.read_text(encoding="utf-8"))
        by_qid: dict[str, set[str]] = {}
        for item in web_overrides["overrides"]:
            by_qid.setdefault(item["qid"], set()).add(item["display"])
        for qid, entry in GROUP_SHORT_DISPLAY.items():
            self.assertIn(qid, by_qid, f"{qid} missing from display-label-overrides.json")
            self.assertEqual(by_qid[qid], {entry["display"]})


if __name__ == "__main__":
    unittest.main()
