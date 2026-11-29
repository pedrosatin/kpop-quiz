import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { joinBaseUrl } from "../src/lib/join-base-url";
import { test, expect } from "./fixtures/consent";
import { dailyBoard, pilotBoard, routeCrosswordDaily } from "./helpers/crossword-daily";

const PHONES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
] as const;
const axeScript = readFileSync(new URL("../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
const evidenceDir = process.env.PILOT_EVIDENCE_DIR;

async function openBoard(page: Page, baseURL: string, board: typeof dailyBoard, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await routeCrosswordDaily(page, board);
  await page.goto(joinBaseUrl(baseURL, "/pt-br/cruzadinha/"));
  await expect(page.locator("#crossword input")).toHaveCount(board.cells.length);
  await page.evaluate(() => document.fonts.ready);
}

async function axeViolations(page: Page) {
  await page.addScriptTag({ content: axeScript });
  return page.evaluate(async () => {
    const engine = (window as unknown as { axe: { run(root: Document, options: unknown): Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } }).axe;
    const result = await engine.run(document, { runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"] } });
    return result.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
  });
}

function gridState(page: Page) {
  return page.locator(".crossword-grid-frame").evaluate((frame) => {
    const grid = frame.querySelector<HTMLElement>(".crossword-grid")!;
    return {
      pageScrollWidth: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
      scrollX: window.scrollX,
      overflowX: getComputedStyle(grid).overflowX,
      scrolls: grid.scrollWidth > grid.clientWidth,
      scrollLeft: grid.scrollLeft,
      maxScroll: grid.scrollWidth - grid.clientWidth,
      start: getComputedStyle(frame, "::before").opacity,
      end: getComputedStyle(frame, "::after").opacity,
      fadeTransition: getComputedStyle(frame, "::after").transitionDuration,
    };
  });
}

function focusedSquare(page: Page) {
  return page.evaluate(() => {
    const input = document.activeElement as HTMLInputElement;
    const square = input.closest(".crossword-cell")!.getBoundingClientRect();
    const marked = input.closest<HTMLElement>(".crossword-grid-frame")!;
    const frame = marked.getBoundingClientRect();
    const fadeWidth = parseFloat(getComputedStyle(marked, "::after").width) || 0;
    const start = frame.left + (marked.hasAttribute("data-more-start") ? fadeWidth : 0);
    const end = frame.right - (marked.hasAttribute("data-more-end") ? fadeWidth : 0);
    const bar = document.querySelector(".crossword-actions")!.getBoundingClientRect();
    const bottom = getComputedStyle(document.querySelector(".crossword-actions")!).position === "sticky" ? Math.min(bar.top, innerHeight) : innerHeight;
    return {
      label: input.getAttribute("aria-label"),
      inside: square.left >= start - 0.5 && square.right <= end + 0.5,
      onScreen: square.top >= -0.5 && square.bottom <= bottom + 0.5,
      scrollX: window.scrollX,
    };
  });
}

for (const viewport of PHONES) {
  test(`crossword 9 columns at ${viewport.width}px: 44px squares in a grid that scrolls alone`, async ({ page, baseURL }) => {
    await openBoard(page, baseURL!, dailyBoard, viewport);

    const sizes = await page.locator("#crossword input").evaluateAll((inputs) =>
      inputs.map((input) => input.getBoundingClientRect()).map((r) => Math.min(r.width, r.height)));
    expect(Math.min(...sizes), "smallest square").toBeGreaterThanOrEqual(44);
    expect(await axeViolations(page)).toEqual([]);

    const before = await gridState(page);
    expect(before.pageScrollWidth, "page scrolls sideways").toBeLessThanOrEqual(before.viewport);
    expect(before.overflowX).toBe("auto");
    expect(before.scrolls).toBe(true);
    expect([before.start, before.end]).toEqual(["0", "1"]);
    if (evidenceDir && viewport.width === 320) {
      mkdirSync(evidenceDir, { recursive: true });
      await page.locator(".crossword-board").screenshot({ path: join(evidenceDir, `crossword-9-colunas-${viewport.width}.png`), animations: "disabled" });
    }

    await page.locator(".crossword-grid").evaluate((grid) => grid.scrollBy({ left: grid.scrollWidth, behavior: "instant" }));
    await expect.poll(async () => (await gridState(page)).start).toBe("1");
    await expect.poll(async () => (await gridState(page)).end).toBe("0");
    const after = await gridState(page);
    expect(after.scrollX).toBe(0);
    expect(after.pageScrollWidth).toBeLessThanOrEqual(after.viewport);
  });

  test(`crossword 9 columns at ${viewport.width}px: picking a clue or typing keeps the square in sight`, async ({ page, baseURL }) => {
    await openBoard(page, baseURL!, dailyBoard, viewport);
    const pick = async (number: number, direction: "across" | "down") => {
      const clue = page.getByRole("button", { name: new RegExp(`^${number} ${direction === "across" ? "Horizontal" : "Vertical"}:`) });
      await clue.focus();
      await page.keyboard.press("Enter");
    };
    const expectInSight = async (label: string) => {
      await expect.poll(() => focusedSquare(page).then(({ inside, onScreen }) => inside && onScreen), label).toBe(true);
      expect((await focusedSquare(page)).scrollX).toBe(0);
    };
    await pick(1, "down");
    await expectInSight("1 Down, first square");
    for (const letter of "UNIT".slice(0, 3)) {
      await page.keyboard.type(letter);
      await expectInSight(`1 Down after ${letter}`);
    }
    await pick(5, "across");
    await expectInSight("5 Across, first square");
    await pick(2, "across");
    for (const letter of "BLACKSWA") {
      await page.keyboard.type(letter);
      await expectInSight(`2 Across after ${letter}`);
    }
    await expect.poll(async () => (await gridState(page)).end).toBe("0");
  });
}

test("crossword wide grid: the fades appear without motion when the player asks for less", async ({ page, baseURL }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openBoard(page, baseURL!, dailyBoard, PHONES[0]);
  expect(parseFloat((await gridState(page)).fadeTransition)).toBeLessThan(0.001);
});

for (const [name, board, viewport] of [
  ["6x4 pilot at 390px", pilotBoard, PHONES[1]],
  ["8x9 daily at 1440px", dailyBoard, { width: 1440, height: 900 }],
] as const) {
  test(`crossword ${name}: a grid that fits keeps its squares and shows no fade`, async ({ page, baseURL }) => {
    await openBoard(page, baseURL!, board, viewport);
    const state = await gridState(page);
    expect(state.scrolls).toBe(false);
    expect([state.start, state.end]).toEqual(["0", "0"]);
    const { square, before } = await page.locator(".crossword-board").evaluate((boardBox) => {
      const grid = boardBox.querySelector<HTMLElement>(".crossword-grid")!;
      const style = getComputedStyle(grid);
      const probe = document.createElement("div");
      probe.style.width = "var(--crossword-cell)";
      boardBox.append(probe);
      const cell = probe.getBoundingClientRect().width;
      probe.remove();
      const cols = Number(style.getPropertyValue("--crossword-cols"));
      const gap = parseFloat(style.columnGap);
      const width = boardBox.clientWidth;
      return { square: grid.querySelector(".crossword-cell")!.getBoundingClientRect().width, before: Math.min(cell, (width - (cols - 1) * gap) / cols) };
    });
    expect(square).toBeCloseTo(before, 1);
  });
}
