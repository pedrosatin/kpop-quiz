import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse, type AtRule, type Node, type Root, type Rule } from "postcss";
import { describe, expect, it } from "vitest";
import { readAstroStyles } from "./astro-styles";

const componentsDir = join(__dirname, "../components");
const cssStyles = [
  ...globSync("**/*.css", { cwd: __dirname }).map((file) => join(__dirname, file)),
  ...globSync("**/*.css", { cwd: componentsDir }).map((file) => join(componentsDir, file)),
].sort().map((from) => parse(readFileSync(from, "utf8"), { from }));
const srcDir = join(__dirname, "..");
const styles = [...cssStyles, ...readAstroStyles(srcDir).map(({ file, css }) => parse(css, { from: join(srcDir, file) }))];
const codeGroupsSheet = "components/CodeGroups/code-groups.css";
const runtimeTokens = [
  "--consent-banner-height",
  "--crossword-cols",
  "--crossword-rows",
  "--game-actions-height",
  "--grid-cols",
  "--grid-rows",
  "--marks",
  "--ng-reveal-delay",
  "--ng-rows",
  "--picker-vv-height",
  "--picker-vv-top",
  "--word-length",
];
const fadeSelector = '[data-reduced-motion="fade"]';

function isFineHoverQuery(query: string): boolean {
  if (/\b(?:not|or)\b|,/i.test(query)) return false;
  const conditions = query.toLowerCase().split(/\band\b/).map((part) => part.replace(/\s/g, ""));
  return conditions.includes("(hover:hover)") && conditions.includes("(pointer:fine)");
}

function ungatedHoverSelectors(sheet: Root): string[] {
  const violations: string[] = [];
  sheet.walkRules((rule) => {
    if (!/:hover\b/i.test(rule.selector)) return;
    for (let ancestor: Node["parent"] = rule.parent; ancestor; ancestor = ancestor.parent) {
      if (ancestor.type !== "atrule") continue;
      const { name, params } = ancestor as AtRule;
      if (name === "media" && isFineHoverQuery(params)) {
        return;
      }
    }
    const location = rule.source?.start?.line;
    violations.push([sheet.source?.input.file, location, rule.selector].filter(Boolean).join(": "));
  });
  return violations;
}

function customProperties(sheet: Root): Record<string, string> {
  const properties: Record<string, string> = {};
  sheet.walkDecls(/^--/, ({ prop, value }) => {
    properties[prop] = value;
  });
  return properties;
}

describe("shared CSS contracts", () => {
  it("requires a fine hover-capable pointer for every hover selector", () => {
    expect(styles.length).toBeGreaterThan(0);
    expect(styles.some((sheet) => sheet.source?.input.file?.endsWith(codeGroupsSheet))).toBe(true);
    expect(styles.some((sheet) => sheet.source?.input.file?.endsWith("GroupPage.astro"))).toBe(true);
    expect(styles.flatMap(ungatedHoverSelectors)).toEqual([]);
  });

  it("flags an ungated hover added to a component stylesheet", () => {
    const sheet = styles.find((entry) => entry.source?.input.file?.endsWith(codeGroupsSheet))!;
    const from = sheet.source!.input.file!;
    const broken = parse(`${readFileSync(from, "utf8")}\n.code-chip:hover { color: red; }`, { from });
    expect(ungatedHoverSelectors(broken)).toEqual([expect.stringContaining(`${codeGroupsSheet}: `)]);
  });

  it.each([
    ".button:hover { color: red }",
    "@media (hover: hover) { .button:hover { color: red } }",
    "@media (hover: hover), (pointer: fine) { .button:hover { color: red } }",
    "@media not (hover: hover) and (pointer: fine) { .button:hover { color: red } }",
  ])("catches hover without the full gate in %s", (css) => {
    expect(ungatedHoverSelectors(parse(css))).toHaveLength(1);
  });

  it("uses only CSS tokens defined in styles or supplied at runtime", () => {
    const defined = new Set([...runtimeTokens, ...styles.flatMap((sheet) => Object.keys(customProperties(sheet)))]);
    const missing: string[] = [];
    for (const sheet of styles) {
      sheet.walkDecls(({ value, source }) => {
        for (const match of value.matchAll(/\bvar\(\s*(--[\w-]+)/g)) {
          const token = match[1]!;
          if (!defined.has(token)) missing.push(`${sheet.source?.input.file}:${source?.start?.line}: ${token}`);
        }
      });
    }
    expect(missing).toEqual([]);
  });

  it("defines the motion scale and caps every duration token at 300ms", () => {
    const tokens = customProperties(parse(readFileSync(join(__dirname, "tokens.css"), "utf8")));
    expect(tokens).toMatchObject({
      "--ease-in-out": "cubic-bezier(0.77, 0, 0.175, 1)",
      "--duration-press": "160ms",
      "--duration-ui": "200ms",
      "--duration-fade": "150ms",
    });
    for (const sheet of styles) {
      sheet.walkDecls(/^--duration-/, ({ prop, value }) => {
        const time = /^(\d+(?:\.\d+)?)(ms|s)$/.exec(value);
        expect(time, prop).not.toBeNull();
        const [, amount, unit] = time!;
        expect(Number(amount) * (unit === "s" ? 1000 : 1), prop).toBeLessThanOrEqual(300);
      });
    }
  });

  it("restores fade duration only on the marked element under reduced motion", () => {
    const optIns: Rule[] = [];
    for (const sheet of styles) {
      sheet.walkRules(/\[data-reduced-motion\b/, (rule) => {
        const restoresDuration = rule.nodes.some((node) =>
          node.type === "decl" && node.important && /^(animation|transition)-duration$/.test(node.prop),
        );
        if (restoresDuration) optIns.push(rule);
      });
    }
    expect(optIns).toHaveLength(1);
    const rule = optIns[0]!;
    expect(rule.selector).toBe(fadeSelector);
    expect(rule.parent).toMatchObject({ type: "atrule", name: "media", params: "(prefers-reduced-motion: reduce)" });
    expect(rule.nodes).toMatchObject([
      { type: "decl", prop: "transition-duration", value: "var(--duration-fade)", important: true },
      { type: "decl", prop: "animation-duration", value: "var(--duration-fade)", important: true },
    ]);
  });
});
