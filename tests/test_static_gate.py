import json
import tempfile
import unittest
from pathlib import Path

from scripts.static_gate import (
    Finding,
    find_new,
    metric_value,
    parse_knip,
    parse_knip_hints,
    parse_oxlint,
    parse_renames,
    parse_ruff,
    parse_sarif,
)


def complexity(count, path="pkg/a.py", name="load"):
    return Finding("qlty:function-complexity", path, f"Function with high complexity (count = {count}): {name}", 1)


class FindNewTest(unittest.TestCase):
    def test_legacy_finding_passes_when_it_moves_or_improves(self):
        for count in (71, 72):
            head = [Finding("qlty:function-complexity", "pkg/a.py", complexity(count).message, 90)]

            self.assertEqual(find_new([complexity(72)], head, {}), [])

    def test_worse_metric_is_new(self):
        head = [complexity(73)]

        self.assertEqual(find_new([complexity(72)], head, {}), head)

    def test_metric_allowance_is_matched_one_to_one(self):
        def params(count):
            message = f"Arrow function has too many parameters ({count}). Maximum allowed is 4."
            return Finding("eslint(max-params)", "web/src/a.ts", message, count)

        self.assertEqual(find_new([params(5), params(8)], [params(5), params(7)], {}), [])
        self.assertEqual(find_new([params(5), params(8)], [params(6), params(8)], {}), [params(6)])

    def test_metric_value_reads_every_tool_message(self):
        messages = (
            "Function with high complexity (count = 9): run",
            "Deeply nested control flow (level = 9)",
            "`load` is too complex (9 > 8)",
            "function `load` has a complexity of 9. Maximum allowed is 8.",
            "Blocks are nested too deeply (9). Maximum allowed is 4.",
        )

        self.assertEqual([metric_value(message) for message in messages], [9] * len(messages))

    def test_second_occurrence_in_the_same_file_is_new(self):
        finding = complexity(20)

        self.assertEqual(find_new([finding], [finding, finding], {}), [finding])

    def test_same_rule_in_another_function_is_new(self):
        added = complexity(20, name="save")

        self.assertEqual(find_new([complexity(20)], [complexity(20), added], {}), [added])

    def test_preserves_digits_in_function_names(self):
        base = [Finding("C901", "pkg/a.py", "`load1` is too complex (16 > 15)", 10)]
        head = [Finding("C901", "pkg/a.py", "`load2` is too complex (16 > 15)", 20)]

        self.assertEqual(find_new(base, head, {}), head)

    def test_renamed_file_keeps_its_legacy_findings(self):
        head = [complexity(20, path="pkg/b.py")]

        self.assertEqual(find_new([complexity(20)], head, {"pkg/b.py": "pkg/a.py"}), [])

    def test_duplication_blocks_different_hash_or_extra_location(self):
        def sarif_clone(hash_value, related_count=1):
            related = [
                {"physicalLocation": {"artifactLocation": {"uri": f"b{i}.ts"}, "region": {"startLine": 1}}}
                for i in range(related_count)
            ]
            result = {
                "ruleId": "qlty:similar-code",
                "message": {"text": "Found 20 lines of similar code"},
                "properties": {"structural_hash": hash_value},
                "locations": [{"physicalLocation": {"artifactLocation": {"uri": "a.ts"}, "region": {"startLine": 1}}}],
                "relatedLocations": related,
            }
            return parse_sarif(json.dumps({"runs": [{"results": [result]}]}))

        base = sarif_clone("hash-old", related_count=1)
        same = sarif_clone("hash-old", related_count=1)
        different_hash = sarif_clone("hash-new", related_count=1)
        extra_copy = sarif_clone("hash-old", related_count=2)

        self.assertEqual(find_new(base, same, {}), [])
        self.assertEqual(find_new(base, different_hash, {}), different_hash)
        self.assertEqual(find_new(base, extra_copy, {}), extra_copy)


class AnchoredFindingsTest(unittest.TestCase):
    def test_duplication_shrinking_passes_and_growing_fails(self):
        def sarif_clone(copies):
            def at(uri):
                return {"physicalLocation": {"artifactLocation": {"uri": uri}, "region": {"startLine": 1}}}

            result = {
                "ruleId": "qlty:similar-code",
                "message": {"text": "Found 20 lines of similar code"},
                "properties": {"structural_hash": "h"},
                "locations": [at("a.ts")],
                "relatedLocations": [at(f"b{i}.ts") for i in range(copies - 1)],
            }
            return parse_sarif(json.dumps({"runs": [{"results": [result]}]}))

        self.assertEqual(find_new(sarif_clone(3), sarif_clone(2), {}), [])
        self.assertEqual(find_new(sarif_clone(3), sarif_clone(3), {}), [])
        self.assertEqual(find_new(sarif_clone(3), sarif_clone(4), {}), sarif_clone(4))

    def test_max_depth_is_anchored_to_the_enclosing_function(self):
        message = "Blocks are nested too deeply ({}). Maximum allowed is 4."

        def scan(source):
            with tempfile.TemporaryDirectory() as directory:
                root = Path(directory)
                (root / "web/src").mkdir(parents=True)
                (root / "web/src/a.ts").write_text(source)
                diagnostics = [
                    {"code": "eslint(max-depth)", "filename": "src/a.ts", "message": message.format(depth), "labels": [{"span": {"line": line}}]}
                    for line, depth in lines_and_depths
                ]
                return parse_oxlint(json.dumps({"diagnostics": diagnostics}), root)

        source = "function first() {\n  if (a) {\n  }\n}\nfunction second() {\n  if (b) {\n  }\n}\n"
        lines_and_depths = [(2, 8), (6, 5)]
        base = scan(source)
        lines_and_depths = [(2, 5), (6, 7)]
        head = scan(source)

        self.assertEqual(find_new(base, head, {}), [head[1]])

    def test_max_depth_survives_line_shifts(self):
        message = "Blocks are nested too deeply (6). Maximum allowed is 4."
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / "web").mkdir()
            (root / "web/a.ts").write_text("const run = (x) => {\n  if (x) {}\n};\n")
            (root / "web/b.ts").write_text("// pad\n// pad\nconst run = (x) => {\n  if (x) {}\n};\n")

            def diagnostics(name, line):
                return json.dumps({"diagnostics": [{"code": "c", "filename": name, "message": message, "labels": [{"span": {"line": line}}]}]})

            base = parse_oxlint(diagnostics("a.ts", 2), root)
            head = parse_oxlint(diagnostics("b.ts", 4), root)

        self.assertEqual(find_new(base, head, {"web/b.ts": "web/a.ts"}), [])

    def test_parse_knip_hints_reads_the_hint_rows(self):
        output = "Configuration hints (2)\nbogus-pkg  Remove from knip.json → ignoreDependencies\nx  Remove from knip.json → ignoreBinaries\n"

        hints = parse_knip_hints(output)

        self.assertEqual([hint.rule for hint in hints], ["config-hint", "config-hint"])
        self.assertEqual(hints[0].subject, "bogus-pkg  Remove from knip.json → ignoreDependencies")
        self.assertEqual(find_new([], hints, {}), hints)
        self.assertEqual(find_new(hints, hints, {}), [])
        self.assertEqual(parse_knip_hints("nothing here\n"), [])


class ParseTest(unittest.TestCase):
    def test_parse_renames_reads_nul_delimited_paths_with_spaces_and_percent(self):
        raw = "M\0a.py\0R090\0old name.py\0new name.py\0R100\0lit%20a.py\0lit%20b.py\0"
        self.assertEqual(parse_renames(raw), {"new name.py": "old name.py", "lit%20b.py": "lit%20a.py"})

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

    def test_parse_knip_reads_named_grouped_and_extra_categories(self):
        issue = {
            "file": "src/a.ts",
            "exports": [{"name": "unused", "line": 7}],
            "duplicates": [[{"name": "a"}, {"name": "b"}]],
            "nsExports": [{"name": "nsVal", "line": 12}],
            "nsTypes": [{"name": "NsType", "line": 15}],
            "subpaths": [{"name": "./sub", "line": 1}],
        }

        self.assertEqual(
            parse_knip(json.dumps({"issues": [issue]})),
            [
                Finding("duplicates", "web/src/a.ts", "a, b", 1),
                Finding("exports", "web/src/a.ts", "unused", 7),
                Finding("nsExports", "web/src/a.ts", "nsVal", 12),
                Finding("nsTypes", "web/src/a.ts", "NsType", 15),
                Finding("subpaths", "web/src/a.ts", "./sub", 1),
            ],
        )

    def test_parse_sarif_decodes_uri_and_reads_function_fingerprint(self):
        location = {"artifactLocation": {"uri": "my%20file.py"}, "region": {"startLine": 5}}
        result = {
            "ruleId": "qlty:function-complexity",
            "message": {"text": "Function with high complexity (count = 20): run"},
            "partialFingerprints": {"function.name": "run"},
            "locations": [{"physicalLocation": location}],
        }

        self.assertEqual(
            parse_sarif(json.dumps({"runs": [{"results": [result]}]})),
            [Finding("qlty:function-complexity", "my file.py", "Function with high complexity (count = 20): run", 5, subject="run")],
        )


if __name__ == "__main__":
    unittest.main()
