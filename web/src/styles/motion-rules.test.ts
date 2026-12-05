import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { readAstroStyles } from "./astro-styles";

type Rule =
  | "transition-all"
  | "layout-property"
  | "ease-in"
  | "scale-zero"
  | "infinite-loop"
  | "duration-over-300"
  | "viewport-height";

interface Violation {
  rule: Rule;
  file: string;
  text: string;
}

const MAX_MS = 300;
const SPINNER = "spin";

const LAYOUT_PROPERTY =
  /^(?:(?:min-|max-)?(?:width|height)|top|right|bottom|left|inset(?:-[a-z]+)*|margin(?:-[a-z]+)*|padding(?:-[a-z]+)*|flex-basis|gap|grid-template-(?:rows|columns))$/;

const VIEWPORT_HEIGHT = /(?<![\w.-])100vh(?![\w-])/i;

const KEYWORDS = new Set([
  "all",
  "none",
  "ease",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "linear",
  "step-start",
  "step-end",
  "normal",
  "reverse",
  "alternate",
  "alternate-reverse",
  "infinite",
  "forwards",
  "backwards",
  "both",
  "running",
  "paused",
  "allow-discrete",
]);

const KNOWN_VIOLATIONS = new Set<string>();

function splitOutsideParens(value: string, separator: "," | " "): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of value) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    const isSeparator = separator === " " ? /\s/.test(char) : char === separator;
    if (depth === 0 && isSeparator) {
      if (current) parts.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  if (current) parts.push(current);
  return parts;
}

function toMs(token: string): number | null {
  const match = token.match(/^(\d*\.?\d+)(ms|s)$/);
  if (!match) return null;
  const amount = Number(match[1]);
  return match[2] === "s" ? amount * 1000 : amount;
}

function stripBlockComments(css: string): string {
  const open = "/" + "*";
  const close = "*" + "/";
  let result = "";
  let index = 0;
  while (index < css.length) {
    const start = css.indexOf(open, index);
    if (start === -1) {
      result += css.slice(index);
      break;
    }
    result += css.slice(index, start);
    const end = css.indexOf(close, start + open.length);
    if (end === -1) break;
    index = end + close.length;
  }
  return result;
}

function declarations(css: string): { prop: string; value: string }[] {
  const found: { prop: string; value: string }[] = [];
  const pattern = /(?:^|[;{}\s])(-{0,2}[a-z][a-z0-9-]*)\s*:\s*([^;{}]+)/gi;
  for (const match of stripBlockComments(css).matchAll(pattern)) {
    const value = match[2]!.replace(/!important/g, "").replace(/\s+/g, " ").trim();
    found.push({ prop: match[1]!.toLowerCase(), value });
  }
  return found;
}

function propertyName(token: string): string | null {
  return /^[a-z-]+$/i.test(token) && !KEYWORDS.has(token) ? token : null;
}

function transitionRules(value: string): Rule[] {
  const rules: Rule[] = [];
  for (const segment of splitOutsideParens(value, ",")) {
    const tokens = splitOutsideParens(segment.trim(), " ");
    if (tokens.includes("all")) rules.push("transition-all");
    const property = tokens.map(propertyName).find((name) => name !== null);
    if (property && LAYOUT_PROPERTY.test(property)) rules.push("layout-property");
    if (tokens.includes("ease-in")) rules.push("ease-in");
    const duration = tokens.map(toMs).find((ms) => ms !== null);
    if (duration != null && duration > MAX_MS) rules.push("duration-over-300");
  }
  return rules;
}

function animationRules(value: string): Rule[] {
  const rules: Rule[] = [];
  for (const segment of splitOutsideParens(value, ",")) {
    const tokens = splitOutsideParens(segment.trim(), " ");
    const name = tokens.map(propertyName).find((token) => token !== null);
    if (tokens.includes("ease-in")) rules.push("ease-in");
    if (name === SPINNER) continue;
    if (tokens.includes("infinite")) rules.push("infinite-loop");
    const duration = tokens.map(toMs).find((ms) => ms !== null);
    if (duration != null && duration > MAX_MS) rules.push("duration-over-300");
  }
  return rules;
}

function rulesFor(prop: string, value: string): Rule[] {
  const segments = splitOutsideParens(value, ",").map((segment) => segment.trim());
  if (prop === "transition") return transitionRules(value);
  if (prop === "animation") return animationRules(value);
  if (prop === "transition-property") {
    return segments.flatMap((segment): Rule[] => {
      if (segment === "all") return ["transition-all"];
      return LAYOUT_PROPERTY.test(segment) ? ["layout-property"] : [];
    });
  }
  if (prop === "transition-duration" || prop === "animation-duration") {
    return segments.some((segment) => (toMs(segment) ?? 0) > MAX_MS) ? ["duration-over-300"] : [];
  }
  if (prop === "transition-timing-function" || prop === "animation-timing-function") {
    return segments.includes("ease-in") ? ["ease-in"] : [];
  }
  if (prop === "animation-iteration-count") {
    return segments.includes("infinite") ? ["infinite-loop"] : [];
  }
  if (/^--(?:duration|transition|ease)/.test(prop)) {
    const rules: Rule[] = [];
    const tokens = splitOutsideParens(value, " ");
    if (tokens.includes("ease-in")) rules.push("ease-in");
    const duration = tokens.map(toMs).find((ms) => ms !== null);
    if (duration != null && duration > MAX_MS) rules.push("duration-over-300");
    return rules;
  }
  if (prop === "scale") return /^0(?:\.0+)?(?:\s|$)/.test(value) ? ["scale-zero"] : [];
  if (prop === "transform") {
    return /\bscale(?:3d)?\(\s*0(?:\.0+)?\s*[,)]/.test(value) ? ["scale-zero"] : [];
  }
  return [];
}

function findViolations(file: string, css: string): Violation[] {
  const found: Violation[] = [];
  const all = declarations(css);
  all.forEach(({ prop, value }, index) => {
    const rules = new Set(rulesFor(prop, value));
    const next = all[index + 1];
    const hasDvhFallback =
      next?.prop === prop &&
      next.value.toLowerCase() === value.toLowerCase().replace(/100vh/g, "100dvh");
    if (VIEWPORT_HEIGHT.test(value) && !hasDvhFallback) rules.add("viewport-height");
    for (const rule of rules) {
      found.push({ rule, file, text: `${prop}: ${value}` });
    }
  });
  return found;
}

function rulesIn(css: string): Rule[] {
  return findViolations("sample.css", css).map((violation) => violation.rule);
}

function styleSheets(): { file: string; css: string }[] {
  const roots: { dir: string; prefix: string }[] = [
    { dir: path.resolve(__dirname), prefix: "" },
    { dir: path.resolve(__dirname, "../components"), prefix: "components/" },
  ];
  const sheets = roots.flatMap(({ dir, prefix }) =>
    fs
      .readdirSync(dir, { recursive: true, encoding: "utf-8" })
      .filter((entry) => entry.endsWith(".css"))
      .map((entry) => ({
        file: `${prefix}${entry.split(path.sep).join("/")}`,
        css: fs.readFileSync(path.join(dir, entry), "utf-8"),
      })),
  );
  return [...sheets, ...readAstroStyles(path.join(__dirname, ".."))];
}

function key(violation: Violation): string {
  return `${violation.rule}|${violation.file}|${violation.text}`;
}

describe("motion rules (DESIGN.md)", () => {
  it("reads every stylesheet under src/styles and src/components", () => {
    const files = styleSheets().map((sheet) => sheet.file);
    expect(files).toContain("tokens.css");
    expect(files).toContain("components.css");
    expect(files).toContain("games/quiz.css");
    expect(files).toContain("components/CodeGroups/code-groups.css");
    expect(files).toContain("components/GroupPage/GroupPage.astro");
  });

  it("flags every violation of a rule, without false positives", () => {
    expect(rulesIn(".a { transition: all 150ms ease; }")).toEqual(["transition-all"]);
    expect(rulesIn(".a { transition-property: all; }")).toEqual(["transition-all"]);
    expect(rulesIn(".a { transition: width 180ms ease; }")).toEqual(["layout-property"]);
    expect(rulesIn(".a { transition: opacity 150ms ease, margin-left 150ms ease; }")).toEqual([
      "layout-property",
    ]);
    expect(rulesIn(".a { transition-property: transform, height; }")).toEqual(["layout-property"]);
    expect(rulesIn(".a { transition: transform 150ms ease-in; }")).toEqual(["ease-in"]);
    expect(rulesIn(".a { animation: pop 150ms ease-in both; }")).toEqual(["ease-in"]);
    expect(rulesIn(".a { animation-timing-function: ease-in; }")).toEqual(["ease-in"]);
    expect(rulesIn(":root { --ease-fast: ease-in; }")).toEqual(["ease-in"]);
    expect(rulesIn("@keyframes k { from { transform: scale(0); } }")).toEqual(["scale-zero"]);
    expect(rulesIn("@keyframes k { from { transform: translateY(4px) scale(0, 0); } }")).toEqual([
      "scale-zero",
    ]);
    expect(rulesIn(".a { scale: 0; }")).toEqual(["scale-zero"]);
    expect(rulesIn(".a { animation: pulse 200ms ease-out infinite; }")).toEqual(["infinite-loop"]);
    expect(rulesIn(".a { animation-iteration-count: infinite; }")).toEqual(["infinite-loop"]);
    expect(rulesIn(".a { animation: slide 0.4s var(--ease-out) both; }")).toEqual([
      "duration-over-300",
    ]);
    expect(rulesIn(".a { transition: opacity 301ms var(--ease-out); }")).toEqual([
      "duration-over-300",
    ]);
    expect(rulesIn(".a { transition-duration: 0.5s; }")).toEqual(["duration-over-300"]);
    expect(rulesIn(":root { --duration-ui: 400ms; }")).toEqual(["duration-over-300"]);
    expect(rulesIn(".a { min-height: 100vh; }")).toEqual(["viewport-height"]);
    expect(rulesIn(".a { min-height: 100VH; }")).toEqual(["viewport-height"]);
    expect(rulesIn(".a { height: calc(100vh - 2rem); }")).toEqual(["viewport-height"]);
    expect(rulesIn(".a { min-height: 100vh; color: red; min-height: 100dvh; }")).toEqual([
      "viewport-height",
    ]);
    expect(rulesIn(".a { transition: width 1s ease-in; }").sort()).toEqual(
      ["duration-over-300", "ease-in", "layout-property"].sort(),
    );

    expect(
      rulesIn(`
        .a { transition: transform var(--duration-press) var(--ease-out), background-color var(--transition-fast); }
        .b { transition: opacity 150ms ease-out, color 300ms ease; }
        .c { animation: spin 700ms linear infinite; }
        .d { animation: pop 180ms var(--ease-in-out) both; transform: scale(0.97); }
        .e { transform: scaleX(0); transform-origin: left center; }
        .f { transition: none; animation: none; }
        .g { transition-duration: 0.01ms !important; animation-iteration-count: 1 !important; }
        .h { scale: 0.96; width: 100%; padding: 0 1rem; }
        .i:hover { color: red; }
        .j { min-height: 100vh; min-height: 100dvh; }
        .k { height: calc(100vh - 2rem); height: calc(100dvh - 2rem); }
        .l { max-height: 90vh; }
      `),
    ).toEqual([]);
  });

  it("finds no violation in the stylesheets beyond the known offenders", () => {
    const violations = styleSheets().flatMap((sheet) => findViolations(sheet.file, sheet.css));
    const fresh = violations.filter((violation) => !KNOWN_VIOLATIONS.has(key(violation)));
    expect(fresh.map(key)).toEqual([]);
  });

  it("lists only known offenders that still exist in the stylesheets", () => {
    const current = new Set(styleSheets().flatMap((sheet) => findViolations(sheet.file, sheet.css)).map(key));
    expect([...KNOWN_VIOLATIONS].filter((known) => !current.has(known))).toEqual([]);
  });

  it("flags a violation added to a real stylesheet", () => {
    const quiz = styleSheets().find((sheet) => sheet.file === "games/quiz.css")!;
    const broken = `${quiz.css}\n.quiz-extra { transition: all 400ms ease-in; transform: scale(0); }`;
    const rules = new Set(
      findViolations(quiz.file, broken)
        .filter((violation) => !KNOWN_VIOLATIONS.has(key(violation)))
        .map((violation) => violation.rule),
    );
    expect([...rules].sort()).toEqual(["duration-over-300", "ease-in", "scale-zero", "transition-all"]);
  });

  it("flags a violation added to a component stylesheet", () => {
    const sheet = styleSheets().find((entry) => entry.file === "components/CodeGroups/code-groups.css")!;
    const broken = `${sheet.css}\n.code-chip { transition: all 400ms ease-in; transform: scale(0); }`;
    const fresh = findViolations(sheet.file, broken).filter((violation) => !KNOWN_VIOLATIONS.has(key(violation)));
    expect(new Set(fresh.map((violation) => violation.file))).toEqual(new Set([sheet.file]));
    expect([...new Set(fresh.map((violation) => violation.rule))].sort()).toEqual([
      "duration-over-300",
      "ease-in",
      "scale-zero",
      "transition-all",
    ]);
  });
});
