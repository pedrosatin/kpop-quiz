import { globSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parse, type AtRule, type Declaration, type Node, type Root } from "postcss";
import { describe, expect, it } from "vitest";

const srcDir = join(__dirname, "..");
const sheets = globSync("**/*.css", { cwd: srcDir }).sort().map((file) => {
  const from = join(srcDir, file);
  return parse(readFileSync(from, "utf8"), { from });
});

const UPPERCASE_LETTER_SELECTORS = new Set([
  ".name-guess-cell",
  ".name-guess-target-name",
  ".crossword-cell input",
]);

const SIDE_BORDER = /^border-(?:top|left|right|inline|inline-start|inline-end|block-start)(?:-width)?$/;

function where(decl: Declaration): string {
  const file = decl.source?.input.file;
  return `${file ? relative(srcDir, file) : "inline"}:${decl.source?.start?.line}: ${decl.prop}: ${decl.value}`;
}

function insideForcedColors(decl: Declaration): boolean {
  for (let node: Node | undefined = decl.parent as Node | undefined; node; node = node.parent as Node | undefined) {
    if (node.type === "atrule" && (node as AtRule).name === "media" && /forced-colors:\s*active/.test((node as AtRule).params)) {
      return true;
    }
  }
  return false;
}

function toPx(length: string): number {
  const match = length.match(/^(-?[\d.]+)(px|rem|em)?$/);
  if (!match) return Number.NaN;
  const value = Number.parseFloat(match[1]!);
  return match[2] === "rem" || match[2] === "em" ? value * 16 : value;
}

function splitLayers(value: string): string[] {
  const layers: string[] = [];
  let depth = 0;
  let current = "";
  for (const char of value) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) {
      layers.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  layers.push(current);
  return layers.map((layer) => layer.trim());
}

function isSolidOffsetShadow(value: string): boolean {
  return splitLayers(value).some((layer) => {
    if (/\binset\b|^none$/.test(layer)) return false;
    const withoutFunctions = layer.replace(/[\w-]+\([^()]*(?:\([^()]*\)[^()]*)*\)/g, " ");
    const lengths = withoutFunctions.split(/\s+/).filter((token) => /^-?[\d.]+(?:px|rem|em)?$/.test(token)).map(toPx);
    if (lengths.length < 2) return false;
    const [x, y, blur = 0] = lengths;
    return (x !== 0 || y !== 0) && blur === 0;
  });
}

function thickSideBorders(sheet: Root): string[] {
  const violations: string[] = [];
  sheet.walkDecls(SIDE_BORDER, (decl) => {
    if (insideForcedColors(decl)) return;
    const width = decl.value.split(/\s+/).map(toPx).find((px) => !Number.isNaN(px));
    if (width !== undefined && width > 2) violations.push(where(decl));
  });
  return violations;
}

function solidShadows(sheet: Root): string[] {
  const violations: string[] = [];
  sheet.walkDecls((decl) => {
    if (decl.prop !== "box-shadow" && !decl.prop.startsWith("--shadow")) return;
    if (isSolidOffsetShadow(decl.value)) violations.push(where(decl));
  });
  return violations;
}

function spacedUppercase(sheet: Root): string[] {
  const violations: string[] = [];
  sheet.walkDecls("text-transform", (decl) => {
    if (!/\buppercase\b/.test(decl.value)) return;
    const rule = decl.parent;
    const selector = rule?.type === "rule" ? (rule as unknown as { selector: string }).selector : "";
    if (!UPPERCASE_LETTER_SELECTORS.has(selector)) violations.push(`${where(decl)} (${selector})`);
  });
  return violations;
}

describe("Photocard visual rules (DESIGN.md, Visual)", () => {
  it("reads the app stylesheets", () => {
    expect(sheets.length).toBeGreaterThan(10);
  });

  it("has no thick colored border on the top or the side of a card, notice or item", () => {
    expect(sheets.flatMap(thickSideBorders)).toEqual([]);
  });

  it("raises surfaces with blurred shadows only, never a solid offset shadow", () => {
    expect(sheets.flatMap(solidShadows)).toEqual([]);
  });

  it("keeps uppercase to the letters of tiles and answers", () => {
    expect(sheets.flatMap(spacedUppercase)).toEqual([]);
  });

  it.each([
    ".game-card { border-top: 0.35rem solid var(--color-theme); }",
    ".callout { border-left: 0.25rem solid var(--color-theme); }",
    ".item { border-inline-start: 4px solid red; }",
    ".item { border-left-width: 3px; }",
  ])("catches a thick side border in %s", (css) => {
    expect(thickSideBorders(parse(css))).toHaveLength(1);
  });

  it.each([
    ".site-header { border-bottom: 1px solid var(--color-border-subtle); }",
    ".chevron { border-right: 2px solid currentColor; }",
    "@media (forced-colors: active) { .frame::before { border-left: 3px solid CanvasText; } }",
  ])("allows hairlines, chevrons and forced-colors outlines in %s", (css) => {
    expect(thickSideBorders(parse(css))).toEqual([]);
  });

  it.each([
    ":root { --shadow-card: 0 0.5rem 0 color-mix(in srgb, var(--color-text) 12%, transparent); }",
    ".card { box-shadow: 4px 4px 0 #000; }",
    ".card { box-shadow: 0 1px 2px red, 0 6px rgb(0 0 0 / 0.2); }",
  ])("catches a solid offset shadow in %s", (css) => {
    expect(solidShadows(parse(css))).toHaveLength(1);
  });

  it.each([
    ":root { --shadow-card: 0 2px 12px light-dark(rgb(43 22 34 / 0.07), transparent); }",
    ".tile { box-shadow: inset 0 0 0 2px var(--color-focus); }",
    ".dragging { box-shadow: 0 0 0 2px var(--color-action), var(--shadow-overlay); }",
    ".card { box-shadow: none; }",
  ])("allows blurred, inset and ring shadows in %s", (css) => {
    expect(solidShadows(parse(css))).toEqual([]);
  });

  it.each([
    ".kicker { letter-spacing: 0.09em; text-transform: uppercase; }",
    ".result-stat-label { text-transform: uppercase; }",
  ])("catches uppercase labels in %s", (css) => {
    expect(spacedUppercase(parse(css))).toHaveLength(1);
  });
});
