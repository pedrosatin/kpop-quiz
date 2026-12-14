import { describe, expect, it } from "vitest";
import {
  coverageOf,
  crapScore,
  lineCoverage,
  mergeCoverageJson,
  parseLcov,
  renderReport,
  scoreFunctions,
  toFunction,
} from "../../scripts/crap-score.mjs";

const lcov = parseLcov(
  [
    "TN:",
    "SF:/repo/src/a.ts",
    "FN:1,outer",
    "FN:2,inner",
    "FNDA:3,outer",
    "FNDA:0,inner",
    "DA:1,3",
    "DA:2,3",
    "DA:3,0",
    "DA:5,3",
    "end_of_record",
  ].join("\n"),
  "/repo",
);
const record = lcov.get("src/a.ts");

const fn = (line: number, endLine: number, name = "f", complexity = 4) => ({
  file: "src/a.ts",
  name,
  complexity,
  line,
  endLine,
  start: line * 100,
  end: endLine * 100 + 99,
});

describe("crapScore", () => {
  it("applies the formula at both ends and in the middle", () => {
    expect(crapScore(5, 1)).toBe(5);
    expect(crapScore(5, 0)).toBe(30);
    expect(crapScore(4, 0.5)).toBe(6);
  });
});

describe("parseLcov", () => {
  it.each(["src/a.ts", "./src/a.ts", "/repo/src/a.ts"])("keys %s by the repo-relative path", (path) => {
    expect([...parseLcov(`SF:${path}\nDA:1,1\nend_of_record`, "/repo").keys()]).toEqual(["src/a.ts"]);
  });
});

describe("coverageOf", () => {
  const outer = fn(1, 6);
  const inner = fn(2, 4);

  it("leaves the body of a nested function out of the outer one", () => {
    expect(coverageOf(outer, [outer, inner], record)).toBe(1);
  });

  it("gives zero to a declared function that never ran", () => {
    expect(coverageOf(inner, [outer, inner], record)).toBe(0);
  });

  it("uses the share of executed lines", () => {
    expect(coverageOf(fn(3, 5), [], record)).toBe(0.5);
  });

  it("gives zero to a file missing from the report", () => {
    expect(coverageOf(outer, [outer], undefined)).toBe(0);
  });

  it("gives zero to a range without executable lines or declaration", () => {
    expect(coverageOf(fn(8, 9), [], record)).toBe(0);
  });

  it("disambiguates two functions on the same line using coverage-final.json columns", () => {
    const merged = mergeCoverageJson(
      parseLcov("SF:./src/a.ts\nDA:1,2\nend_of_record", "/repo"),
      JSON.stringify({
        "/repo/src/a.ts": {
          fnMap: {
            "0": { decl: { start: { line: 1, column: 6 } } },
            "1": { decl: { start: { line: 1, column: 25 } } },
          },
          f: { "0": 2, "1": 0 },
        },
      }),
      "/repo",
    );
    const sameLineRecord = merged.get("src/a.ts");
    expect(coverageOf({ ...fn(1, 1, "hit"), column: 6 }, [], sameLineRecord)).toBe(1);
    expect(coverageOf({ ...fn(1, 1, "miss"), column: 25 }, [], sameLineRecord)).toBe(0);
  });

  it("assigns one-to-one V8 hits when an outer arrow returns an uncalled named function on the same line", () => {
    const merged = mergeCoverageJson(
      parseLcov("SF:src/a.ts\nDA:1,1\nend_of_record", "/repo"),
      JSON.stringify({
        "/repo/src/a.ts": {
          fnMap: {
            "0": { decl: { start: { line: 1, column: 8 } }, loc: { start: { line: 1, column: 8 }, end: { line: 1, column: 38 } } },
            "1": { decl: { start: { line: 1, column: 21 } }, loc: { start: { line: 1, column: 12 }, end: { line: 1, column: 38 } } },
          },
          f: { "0": 1, "1": 0 },
        },
      }),
      "/repo",
    );
    const outerFn = { ...fn(1, 1, "f"), column: 8, endColumn: 38, start: 8, end: 38 };
    const innerFn = { ...fn(1, 1, "inner"), column: 12, endColumn: 38, start: 12, end: 38 };
    const scored = scoreFunctions([outerFn, innerFn], merged, "/repo");
    const byName = Object.fromEntries(scored.map((item: { name: string; coverage: number }) => [item.name, item.coverage]));
    expect(byName.f).toBe(1);
    expect(byName.inner).toBe(0);
  });
});

describe("toFunction", () => {
  it("turns byte offsets into lines and names an arrow function", () => {
    const source = Buffer.from("// é\nconst sum = async (a) => {\n  return a;\n};\n");
    const offset = source.indexOf("async");
    const diagnostic = {
      filename: "src/a.ts",
      message: "function has a complexity of 1. Maximum allowed is 0.",
      labels: [{ span: { offset, length: source.lastIndexOf("}") + 1 - offset, line: 2 } }],
    };
    expect(toFunction(diagnostic, source)).toMatchObject({ name: "sum", complexity: 1, line: 2, endLine: 4 });
  });
});

describe("report", () => {
  it("sorts by CRAP and flags what passes the threshold", () => {
    const scored = scoreFunctions([fn(5, 5, "ok"), fn(3, 3, "bad", 8)], lcov);
    const report = renderReport(scored, lineCoverage(lcov));
    expect(scored.map(({ name }: { name: string }) => name)).toEqual(["bad", "ok"]);
    expect(report).toContain("Line coverage: 75.0%. CRAP > 30: 1.");
    expect(report).toContain("| ⚠️ 72.0 | 8 | 0.0% | `bad` | src/a.ts:3 |");
  });
});
