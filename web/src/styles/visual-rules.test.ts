import { globSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parse, type AtRule, type Declaration, type Node, type Root } from "postcss";
import { describe, expect, it } from "vitest";

const srcDir = join(__dirname, "..");

function astroStyles(source: string): string[] {
  return [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((match) => match[1]!);
}

const cssSheets = globSync("**/*.css", { cwd: srcDir }).map((file) => {
  const from = join(srcDir, file);
  return parse(readFileSync(from, "utf8"), { from });
});
const astroSheets = globSync("**/*.astro", { cwd: srcDir }).flatMap((file) => {
  const from = join(srcDir, file);
  return astroStyles(readFileSync(from, "utf8")).map((css) => parse(css, { from }));
});
const sheets = [...cssSheets, ...astroSheets];

const UPPERCASE_LETTER_SELECTORS = new Set([
  ".name-guess-cell",
  ".name-guess-target-name",
  ".crossword-cell input",
  ".selection-letters",
]);

const SIDE_BORDER = /^border-(?:top|left|right|inline-start|inline-end|block-start)(?:-width)?$/;
const BORDER_WIDTH_SHORTHAND = /^border(?:-block|-inline)?-width$|^border-(?:block|inline)$/;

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

function lengths(value: string): number[] {
  return value.split(/\s+/).map(toPx).filter((px) => !Number.isNaN(px));
}

function thickSideBorders(sheet: Root): string[] {
  const violations: string[] = [];
  sheet.walkDecls((decl) => {
    if (insideForcedColors(decl)) return;
    if (SIDE_BORDER.test(decl.prop)) {
      const width = lengths(decl.value)[0];
      if (width !== undefined && width > 2) violations.push(where(decl));
      return;
    }
    if (!BORDER_WIDTH_SHORTHAND.test(decl.prop)) return;
    const sides = lengths(decl.value);
    if (sides.length === 0) return;
    if (Math.max(...sides) > 2 && new Set(sides).size > 1) violations.push(where(decl));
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

function isCapsOrTracking(decl: Declaration): boolean {
  if (decl.prop === "text-transform") return /\buppercase\b/.test(decl.value);
  if (decl.prop === "font-variant-caps" || decl.prop === "font-variant") return /\b(?:all-)?(?:small|petite)-caps\b|\bunicase\b|\btitling-caps\b/.test(decl.value);
  if (decl.prop === "letter-spacing") {
    const match = decl.value.match(/^([\d.]+)(em|rem|px)$/);
    if (!match) return false;
    const value = Number.parseFloat(match[1]!);
    return match[2] === "px" ? value >= 1 : value >= 0.05;
  }
  return false;
}

const RADIUS_PROP = /^border(?:-[a-z]+)*-radius$/;
const RADIUS_TOKEN = /^(?:var\((--radius-[a-z-]+)\)|0|50%)$/;
const DECLARED_RADII = new Set(
  [...readFileSync(join(__dirname, "tokens.css"), "utf8").matchAll(/(--radius-[a-z-]+)\s*:/g)].map((match) => match[1]!),
);
const RADIUS_EXCEPTIONS = new Set([".result-card-face::after"]);

function literalRadii(sheet: Root): string[] {
  const violations: string[] = [];
  sheet.walkDecls((decl) => {
    if (!RADIUS_PROP.test(decl.prop)) return;
    const rule = decl.parent;
    const selector = rule?.type === "rule" ? (rule as unknown as { selector: string }).selector : "";
    if (RADIUS_EXCEPTIONS.has(selector)) return;
    const parts = decl.value.split(/\s+|\s*\/\s*/).filter(Boolean);
    const known = parts.every((part) => {
      const match = part.match(RADIUS_TOKEN);
      return match !== null && (match[1] === undefined || DECLARED_RADII.has(match[1]));
    });
    if (!known) violations.push(where(decl));
  });
  return violations;
}

function spacedUppercase(sheet: Root): string[] {
  const violations = new Map<Node | undefined, string>();
  sheet.walkDecls((decl) => {
    if (!isCapsOrTracking(decl)) return;
    const rule = decl.parent;
    const selector = rule?.type === "rule" ? (rule as unknown as { selector: string }).selector : "";
    if (!UPPERCASE_LETTER_SELECTORS.has(selector) && !violations.has(rule)) violations.set(rule, `${where(decl)} (${selector})`);
  });
  return [...violations.values()];
}

describe("Photocard visual rules (DESIGN.md, Visual)", () => {
  it("reads the app stylesheets and the <style> blocks of .astro files", () => {
    expect(cssSheets.length).toBeGreaterThan(10);
    expect(astroSheets.length).toBeGreaterThan(0);
  });

  it("extracts every <style> block of an .astro file", () => {
    const source = `---\nconst a = 1;\n---\n<div class="x"></div>\n<style>\n.x { border-top: 4px solid red; }\n</style>\n<style is:global>.y { text-transform: uppercase; }</style>`;
    const blocks = astroStyles(source).map((css) => parse(css));
    expect(blocks).toHaveLength(2);
    expect(thickSideBorders(blocks[0]!)).toHaveLength(1);
    expect(spacedUppercase(blocks[1]!)).toHaveLength(1);
  });

  it("has no thick colored border on the top or the side of a card, notice or item", () => {
    expect(sheets.flatMap(thickSideBorders)).toEqual([]);
  });

  it("raises surfaces with blurred shadows only, never a solid offset shadow", () => {
    expect(sheets.flatMap(solidShadows)).toEqual([]);
  });

  it("rounds corners with the radius tokens only", () => {
    expect(sheets.flatMap(literalRadii)).toEqual([]);
  });

  it.each([
    ".piece { border-radius: 3px; }",
    ".key { border-radius: calc(var(--radius-small) + 2px); }",
    ".card { border-radius: 1.375rem; }",
    ".chip { border-top-left-radius: 999px; }",
    ".tab { border-radius: 0 0 1rem 1rem; }",
  ])("catches a literal radius in %s", (css) => {
    expect(literalRadii(parse(css))).toHaveLength(1);
  });

  it.each([
    ".piece { border-radius: var(--radius-small); }",
    ".dot { border-radius: 50%; }",
    ".cell { border-radius: 0; }",
    ".sheet { border-radius: var(--radius-card) var(--radius-card) 0 0; }",
  ])("allows radius tokens, circles and square corners in %s", (css) => {
    expect(literalRadii(parse(css))).toEqual([]);
  });

  it("keeps uppercase to the letters of tiles and answers", () => {
    expect(sheets.flatMap(spacedUppercase)).toEqual([]);
  });

  it.each([
    ".game-card { border-top: 0.35rem solid var(--color-theme); }",
    ".callout { border-left: 0.25rem solid var(--color-theme); }",
    ".item { border-inline-start: 4px solid red; }",
    ".item { border-left-width: 3px; }",
    ".game-card { border-width: .35rem 0 0; }",
    ".game-card { border-width: 0 0 0 4px; }",
    ".game-card { border-block-width: 0.35rem 0; }",
    ".game-card { border-inline: 4px 0; }",
  ])("catches a thick side border in %s", (css) => {
    expect(thickSideBorders(parse(css))).toHaveLength(1);
  });

  it.each([
    ".site-header { border-bottom: 1px solid var(--color-border-subtle); }",
    ".chevron { border-right: 2px solid currentColor; }",
    "@media (forced-colors: active) { .frame::before { border-left: 3px solid CanvasText; } }",
    ".tile { border-width: 2px; }",
    ".tile { border-width: 3px 3px; }",
    ".rule { border-width: 1px 0 0; }",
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
    ".kicker { letter-spacing: 0.08em; }",
    ".kicker { letter-spacing: .1rem; }",
    ".kicker { letter-spacing: 2px; }",
    ".kicker { font-variant-caps: all-small-caps; }",
    ".kicker { font-variant: small-caps; }",
  ])("catches uppercase labels in %s", (css) => {
    expect(spacedUppercase(parse(css))).toHaveLength(1);
  });

  it.each([
    ".intro h1 { letter-spacing: -0.03em; }",
    ".score { font-variant-numeric: tabular-nums; }",
    ".selection-letters { letter-spacing: 0.12em; }",
  ])("allows tight titles, tabular digits and tile letters in %s", (css) => {
    expect(spacedUppercase(parse(css))).toEqual([]);
  });
});
