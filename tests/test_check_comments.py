import unittest

from scripts.check_comments import CommentHit, _scan_js_ts_raw, scan_js_ts


class JsCommentScannerTests(unittest.TestCase):
    def test_comment_text_and_line_spans(self):
        source = "#!/usr/bin/env node\n\t// header\nconst value = /* first\nsecond */ 1;\n// end"
        self.assertEqual(
            _scan_js_ts_raw(source),
            [
                (1, 1, "#!/usr/bin/env node", "shebang"),
                (2, 2, "// header", "line"),
                (3, 4, "/* first\nsecond */", "block"),
                (5, 5, "// end", "line"),
            ],
        )

    def test_unclosed_block_reaches_end_of_input(self):
        self.assertEqual(_scan_js_ts_raw("/* open\n"), [(1, 2, "/* open\n", "block")])

    def test_escaped_quotes_and_urls_do_not_start_comments(self):
        source = "\n".join(
            (
                r"""const single = '\' // hidden /* hidden */ https://example.com'; // visible""",
                r'''const double = "\" // hidden /* hidden */ https://example.org";''',
                "const continued = 'first\\\n// still a string'; // after continuation",
            )
        )
        self.assertEqual(
            _scan_js_ts_raw(source),
            [(1, 1, "// visible", "line"), (4, 4, "// after continuation", "line")],
        )

    def test_nested_template_interpolations_resume_the_right_template(self):
        source = (
            "const value = `outer // ignored\n"
            "\\${literal} ${ { name: /* in object */ `nested /* ignored */\n"
            "${1 // in nested expression\n"
            "} inner // ignored` }.name } outer /* ignored */\\\n"
            "// still template text\n"
            "${/* in second expression */ 2} end`; // outside"
        )
        self.assertEqual(
            _scan_js_ts_raw(source),
            [
                (2, 2, "/* in object */", "block"),
                (3, 3, "// in nested expression", "line"),
                (6, 6, "/* in second expression */", "block"),
                (6, 6, "// outside", "line"),
            ],
        )

    def test_regex_literals_and_division_use_different_slash_contexts(self):
        source = "\n".join(
            (
                r"const pattern = /[/*]\/\//gi; // after regex",
                r"function make() { return /* before regex */ /[//]/u; }",
                "const value = (12) / 3 / total; /* after division */",
                "const other = values[0]++ / /* in division */ 2;",
                "const makeOther = () => /[//]/; // after arrow",
            )
        )
        self.assertEqual(
            _scan_js_ts_raw(source),
            [
                (1, 1, "// after regex", "line"),
                (2, 2, "/* before regex */", "block"),
                (3, 3, "/* after division */", "block"),
                (4, 4, "/* in division */", "block"),
                (5, 5, "// after arrow", "line"),
            ],
        )

    def test_jsx_expression_comment(self):
        source = 'const view = <button title="https://example.com">{/* label */}Play</button>;'
        self.assertEqual(_scan_js_ts_raw(source), [(1, 1, "/* label */", "block")])

    def test_tool_directives_are_exempt_with_adjusted_line_numbers(self):
        source = "// oxlint-disable-next-line no-alert\nalert();\n/* eslint-disable no-alert */\n// ordinary"
        self.assertEqual(
            scan_js_ts("web/src/view.ts", source, line_offset=2),
            [
                CommentHit(3, 3, "// oxlint-disable-next-line no-alert", "line", "tool_directive"),
                CommentHit(5, 5, "/* eslint-disable no-alert */", "block", "tool_directive"),
                CommentHit(6, 6, "// ordinary", "line"),
            ],
        )
