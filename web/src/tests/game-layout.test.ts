// @vitest-environment node
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const STYLES = join(import.meta.dirname, "../styles");

// Innermost rules only, with the @media condition they sit in.
function rules(css: string): Array<{ media: string; selector: string; body: string }> {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const found: Array<{ media: string; selector: string; body: string }> = [];
  const media: string[] = [];
  let buffer = "";
  for (const char of clean) {
    if (char === "{") {
      const head = buffer.trim();
      buffer = "";
      media.push(head);
    } else if (char === "}") {
      const head = media.pop() ?? "";
      if (!head.startsWith("@")) {
        found.push({ media: media.filter((m) => m.startsWith("@media")).join(" "), selector: head, body: buffer });
      }
      buffer = "";
    } else if (char === ";" && media.length === 0) {
      buffer = "";
    } else {
      buffer += char;
    }
  }
  return found;
}

// The board, the side panel and what the panel holds.
const PANEL_SELECTOR =
  /\.game-layout|\.game-actions|-actions(?![\w-])|-controls|-message|-progress|-result|-verdict|mistakes-remaining|name-guess-(hud|options|play|toast)|virtual-keyboard/;

// Anything that would show the panel or its parts in another order than the
// DOM. A full-row span (grid-column: 1 / -1) keeps the order and is allowed.
const REORDER = [
  /(^|[\s;])order\s*:/,
  /flex-direction\s*:\s*[\w-]*-reverse/,
  /grid-(area|row)(-start|-end)?\s*:/,
  /grid-column(-start|-end)?\s*:(?!\s*1\s*\/\s*-1\s*(;|$))/,
  /grid-template-areas\s*:/,
  /grid-auto-flow\s*:[^;]*column/,
];

function reorderingRules(css: string, allowed: string[] = []) {
  return rules(css).filter(
    ({ selector, body }) =>
      !allowed.includes(selector) && PANEL_SELECTOR.test(selector) && REORDER.some((pattern) => pattern.test(body)),
  );
}

// The name guess from 60rem: the keyboard goes under the board, the panel
// keeps the HUD and the options, and the result takes the full row under
// both, where every game shows its card. Only the HUD and its toast, which
// take no focus, show before the keyboard while coming after it in the DOM.
const NAME_GUESS_AREAS = [
  ".name-guess .game-layout",
  ".name-guess-play",
  ".name-guess-hud",
  ".name-guess-toast",
  ".virtual-keyboard",
  ".name-guess-result",
  ".name-guess-options",
];

const SHEETS = ["components.css", "games/connections.css", "games/grid.css", "games/name-guess.css", "games/crossword.css"];
const read = (sheet: string) => readFileSync(join(STYLES, sheet), "utf-8");

describe("board and side panel layout", () => {
  it("catches each way of reordering the panel", () => {
    const samples = [
      ".game-layout-side { order: -1; }",
      "@media (min-width: 60rem) { .game-layout { flex-direction: column-reverse; } }",
      ".game-layout > .game-actions { grid-area: 1 / 1; }",
      ".connections-controls .btn-primary { grid-column: 1; }",
      ".grid-progress { grid-row: 1; }",
      ".game-layout { grid-template-areas: \"side board\"; }",
    ];
    for (const sample of samples) expect(reorderingRules(sample), sample).toHaveLength(1);
    expect(reorderingRules(".connections-controls .btn-primary { grid-column: 1 / -1; }")).toEqual([]);
    expect(reorderingRules(".map-pilot-answers { grid-area: list; }")).toEqual([]);
  });

  it("keeps the board and the panel in DOM order in the shared and game style sheets", () => {
    for (const sheet of SHEETS) {
      const allowed = sheet === "games/name-guess.css" ? NAME_GUESS_AREAS : [];
      expect(reorderingRules(read(sheet), allowed), sheet).toEqual([]);
    }
  });

  it("places the name guess keyboard under the board from 60rem, and nothing below it", () => {
    const wide = rules(read("games/name-guess.css")).filter(({ media }) => media.includes("min-width: 60rem"));
    const area = (selector: string) =>
      wide.find((rule) => rule.selector === selector)?.body.match(/grid-area:\s*([\w-]+)/)?.[1];
    // Every placed rule sits in the 60rem block; below it the DOM order rules.
    const placed = rules(read("games/name-guess.css")).filter(({ body }) => /grid-(area|template-areas)\s*:/.test(body));
    expect(placed.every(({ media }) => media.includes("min-width: 60rem"))).toBe(true);
    const template = wide.find((rule) => rule.selector === ".name-guess .game-layout")!.body;
    const rows = [...template.matchAll(/"([^"]+)"/g)].map((m) => m[1]!.trim().split(/\s+/));
    expect(area(".name-guess-play")).toBe("board");
    expect(area(".virtual-keyboard")).toBe("keys");
    // The keys take the left column right under the board.
    const keysRow = rows.findIndex((row) => row[0] === "keys");
    expect(rows[keysRow - 1]![0]).toBe("board");
    expect(rows.at(-1)).toEqual(["result", "result"]);
    expect(keysRow).toBe(rows.length - 2);
    // The HUD and the options stay in the right column, in DOM order.
    const right = rows.slice(0, -1).map((row) => row[1]).filter((name) => name && name !== ".");
    expect(right).toEqual(["hud", "options"]);
    expect(area(".name-guess-hud")).toBe("hud");
    expect(area(".name-guess-toast")).toBe("hud");
    expect(area(".name-guess-result")).toBe("result");
    expect(area(".name-guess-options")).toBe("options");
  });

  it("hides the connections mistakes line with the shared class, not a copy of it", () => {
    expect(read("games/connections.css")).not.toMatch(/clip:\s*rect/);
  });

  it("puts the panel beside the board from 60rem and stacks them below", () => {
    const css = rules(read("components.css"));
    const narrow = css.find(({ selector, media }) => selector === ".game-layout" && media === "");
    const wide = css.find(
      ({ selector, media }) => selector === ".game-layout:has(> .game-layout-side)" && media.includes("min-width: 60rem"),
    );
    expect(narrow?.body).toMatch(/flex-direction:\s*column/);
    expect(wide?.body).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) var\(--game-side-width/);
    // Below 60rem the wrapper leaves no box, so the bar inside stays sticky.
    const side = rules(read("components.css")).find(
      ({ selector, media }) => selector === ".game-layout-side" && media === "",
    );
    expect(side?.body).toMatch(/display:\s*contents/);
  });

  it("keeps the grid bar inside a phone screen", () => {
    // The shared bar stretches its button to the full width up to 420px. In
    // the grid's nowrap row that made the bar 504px wide at 390px and left
    // the message no width, so on phones the bar wraps and the button keeps
    // its own width.
    const phone = rules(read("games/grid.css")).filter(({ media }) => media.includes("max-width: 30rem"));
    const body = (selector: string) => phone.find((rule) => rule.selector === selector)?.body ?? "";
    expect(body(".grid-actions")).toMatch(/flex-wrap:\s*wrap/);
    expect(body(".grid-message")).toMatch(/flex-basis:\s*100%/);
    expect(body(".game-actions.grid-actions > .btn")).toMatch(/width:\s*auto/);
    // Overflow stays visible: nothing here hides what does not fit.
    expect(phone.map((rule) => rule.body).join("")).not.toMatch(/overflow(-x)?:\s*(hidden|clip)/);
  });

  it("keeps the action bar sticky under the board and the panel from 60rem", () => {
    const css = rules(read("components.css"));
    const bar = css.filter(({ selector }) => /game-layout(-side)?\s*>\s*\.game-actions/.test(selector));
    expect(bar.map(({ selector }) => selector)).toEqual([".game-layout > .game-actions"]);
    expect(bar[0]!.media).toContain("min-width: 60rem");
    expect(bar[0]!.body).toMatch(/grid-column:\s*1\s*\/\s*-1/);
    expect(bar[0]!.body).not.toMatch(/position\s*:/);
    for (const sheet of SHEETS) expect(read(sheet), sheet).not.toMatch(/game-layout-side\s*>\s*\.[\w-]*actions/);
  });
});
