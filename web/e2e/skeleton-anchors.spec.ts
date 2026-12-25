import { expect, test, type Page } from "@playwright/test";
import { CONSENT_STORAGE_KEY } from "../src/components/Consent/ConsentBanner";
import { holdIslandsAndData, settleFrames } from "./helpers/layout-shift";
import { LOCAL_BUILD_TAG } from "./target";

const TOLERANCE = 2;
const WIDTHS = [320, 390, 1280] as const;

const GAMES = [
  { id: "connections", path: "/pt-br/conexoes/", root: "#connections" },
  { id: "grid", path: "/pt-br/grid/", root: "#grid" },
  { id: "nameGuess", path: "/pt-br/adivinhe/", root: "#name-guess" },
  { id: "crossword", path: "/pt-br/cruzadinha/", root: "#crossword" },
  { id: "strands", path: "/pt-br/palavras-conectadas/", root: "#strands" },
  { id: "wordSearch", path: "/pt-br/caca-palavras/", root: "#word-search" },
  { id: "timeline", path: "/pt-br/linha-do-tempo/", root: "#timeline" },
  { id: "code", path: "/pt-br/codigo/", root: "#code-groups" },
  { id: "map", path: "/pt-br/mapa/", root: ".map-pilot-loading, #map-game" },
] as const;

type Point = { x: number; y: number };

async function rejectConsent(page: Page): Promise<void> {
  await page.addInitScript((key) => localStorage.setItem(key, "rejected"), CONSENT_STORAGE_KEY);
}

async function anchors(page: Page, root: string): Promise<{ header: Point; board: Point }> {
  await page.evaluate(() => document.fonts.ready);
  return page.evaluate((rootSelector) => {
    const header = document.querySelector("#page-title")!.getBoundingClientRect();
    const board = document.querySelector(rootSelector)!.getBoundingClientRect();
    return {
      header: { x: header.x, y: header.y + scrollY },
      board: { x: board.x, y: board.y + scrollY },
    };
  }, root);
}

function expectNear(before: Point, after: Point, label: string): void {
  expect(Math.abs(before.x - after.x), `${label}.x`).toBeLessThanOrEqual(TOLERANCE);
  expect(Math.abs(before.y - after.y), `${label}.y`).toBeLessThanOrEqual(TOLERANCE);
}

async function pageTransfer(page: Page): Promise<{ js: number; css: number }> {
  return page.evaluate(() => {
    let js = 0;
    let css = 0;
    for (const entry of performance.getEntriesByType("resource") as PerformanceResourceTiming[]) {
      const size = entry.transferSize || entry.encodedBodySize || 0;
      if (entry.initiatorType === "script" || /\.js(\?|$)/.test(entry.name)) js += size;
      if (entry.initiatorType === "css" || entry.initiatorType === "link" || /\.css(\?|$)/.test(entry.name)) css += size;
    }
    return { js, css };
  });
}

for (const width of WIDTHS) {
  for (const game of GAMES) {
    test.describe(`${game.id} skeleton anchors at ${width}px`, () => {
      test.use({
        viewport: { width, height: 844 },
        isMobile: width < 900,
        hasTouch: width < 900,
      });
      test.setTimeout(90_000);

      test(`header and board top move at most ${TOLERANCE}px`, { tag: LOCAL_BUILD_TAG }, async ({ page, baseURL }) => {
        await rejectConsent(page);
        const release = await holdIslandsAndData(page);
        await page.goto(`${baseURL}${game.path}`, { waitUntil: "domcontentloaded" });
        await settleFrames(page);
        await expect(page.locator(game.root).first()).toBeAttached();
        await expect(page.locator(".skeleton-region, .map-pilot-loading, [aria-busy='true']").first()).toBeAttached();
        const pending = await anchors(page, game.root);
        release();
        await expect(page.getByTestId("game-board").first()).toBeVisible({ timeout: 45_000 });
        await settleFrames(page);
        const loadedRoot = game.id === "map" ? "#map-game" : game.root;
        const loaded = await anchors(page, loadedRoot);
        expectNear(pending.header, loaded.header, "header");
        expectNear(pending.board, loaded.board, "board");
      });
    });
  }
}

test.describe("skeleton transfer weight", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

  for (const game of GAMES.filter((item) => ["connections", "grid", "nameGuess"].includes(item.id))) {
    test(`${game.id} reports js/css transfer`, { tag: LOCAL_BUILD_TAG }, async ({ page, baseURL }) => {
      await rejectConsent(page);
      await page.goto(`${baseURL}${game.path}`, { waitUntil: "networkidle" });
      await expect(page.getByTestId("game-board").first()).toBeVisible();
      const weight = await pageTransfer(page);
      test.info().annotations.push({
        type: "skeleton-weight",
        description: `${game.id} js=${weight.js}B css=${weight.css}B`,
      });
      console.log(`skeleton-weight ${game.id}: js=${weight.js} css=${weight.css}`);
      expect(weight.js + weight.css).toBeGreaterThan(0);
    });
  }
});
