import json
import tempfile
import unittest
from pathlib import Path

from scripts.static_gate import (
    Finding,
    find_new,
    parse_knip,
    parse_oxlint,
    parse_renames,
    parse_ruff,
    parse_sarif,
)


def complexity(count, path="pkg/a.py", name="load"):
    return Finding("qlty:function-complexity", path, f"Function with high complexity (count = {count}): {name}", 1)


class FindNewTest(unittest.TestCase):
    def test_legacy_finding_is_not_new_when_line_and_count_change(self):
        head = [Finding("qlty:function-complexity", "pkg/a.py", complexity(31).message, 90)]

        self.assertEqual(find_new([complexity(20)], head, {}), [])

    def test_second_occurrence_in_the_same_file_is_new(self):
        finding = complexity(20)

        self.assertEqual(find_new([finding], [finding, finding], {}), [finding])

    def test_same_rule_in_another_function_is_new(self):
        added = complexity(20, name="save")

        self.assertEqual(find_new([complexity(20)], [complexity(20), added], {}), [added])

    def test_renamed_file_keeps_its_legacy_findings(self):
        head = [complexity(20, path="pkg/b.py")]

        self.assertEqual(find_new([complexity(20)], head, {"pkg/b.py": "pkg/a.py"}), [])

    def test_duplication_ignores_the_message(self):
        base = [Finding("qlty:similar-code", "a.ts", "Found 20 lines of similar code", 1)]
        head = [Finding("qlty:similar-code", "a.ts", "Found similar code in 3 locations", 4)]

        self.assertEqual(find_new(base, head, {}), [])


class ParseTest(unittest.TestCase):
    def test_parse_renames_keeps_only_renames(self):
        self.assertEqual(parse_renames("M\ta.py\nR090\told.py\tnew.py\n"), {"new.py": "old.py"})

    def test_parse_ruff_makes_paths_relative(self):
        with tempfile.TemporaryDirectory() as directory:
            output = json.dumps(
                [{"code": "F401", "filename": f"{directory}/pkg/a.py", "message": "unused", "location": {"row": 3}}]
            )

            self.assertEqual(parse_ruff(output, Path(directory)), [Finding("F401", "pkg/a.py", "unused", 3)])

    def test_parse_oxlint_prefixes_the_web_directory(self):
        output = json.dumps(
            {"diagnostics": [{"code": "r", "filename": "src/a.ts", "message": "m", "labels": [{"span": {"line": 2}}]}]}
        )

        self.assertEqual(parse_oxlint(output), [Finding("r", "web/src/a.ts", "m", 2)])

    def test_parse_knip_reads_named_and_grouped_entries(self):
        issue = {
            "file": "src/a.ts",
            "exports": [{"name": "unused", "line": 7}],
            "duplicates": [[{"name": "a"}, {"name": "b"}]],
        }

        self.assertEqual(
            parse_knip(json.dumps({"issues": [issue]})),
            [Finding("duplicates", "web/src/a.ts", "a, b", 1), Finding("exports", "web/src/a.ts", "unused", 7)],
        )

    def test_parse_sarif_reads_the_location(self):
        location = {"artifactLocation": {"uri": "a.py"}, "region": {"startLine": 5}}
        result = {"ruleId": "qlty:x", "message": {"text": "m"}, "locations": [{"physicalLocation": location}]}

        self.assertEqual(
            parse_sarif(json.dumps({"runs": [{"results": [result]}]})),
            [Finding("qlty:x", "a.py", "m", 5)],
        )


if __name__ == "__main__":
    unittest.main()
