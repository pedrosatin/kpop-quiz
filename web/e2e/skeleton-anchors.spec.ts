import { expect, test, type Page } from "@playwright/test";
import { CONSENT_STORAGE_KEY } from "../src/components/Consent/ConsentBanner";
import { holdIslandsAndData, settleFrames } from "./helpers/layout-shift";
import { LOCAL_BUILD_TAG } from "./target";

const TOLERANCE = 2;
const WIDTH = 390;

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

const PIECE_FIT = {
  connections: {
    pending: ".connections-skeleton-tile",
    ready: ".connections-tile",
  },
  timeline: {
    pending: ".timeline-skeleton-card",
    ready: ".timeline-card",
  },
  code: {
    pending: ".code-skeleton-slot",
    ready: ".code-slot",
  },
  nameGuess: {
    pending: ".name-guess-cell",
    ready: ".name-guess-cell",
  },
} as const;

type Point = { x: number; y: number };
type Box = { x: number; y: number; width: number; height: number };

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

async function endBoxes(page: Page, selector: string): Promise<{ first: Box; last: Box; count: number }> {
  return page.evaluate((sel) => {
    const nodes = [...document.querySelectorAll(sel)];
    const first = nodes[0]!.getBoundingClientRect();
    const last = nodes[nodes.length - 1]!.getBoundingClientRect();
    return {
      first: { x: first.x, y: first.y + scrollY, width: first.width, height: first.height },
      last: { x: last.x, y: last.y + scrollY, width: last.width, height: last.height },
      count: nodes.length,
    };
  }, selector);
}

function expectNear(before: Point, after: Point, label: string): void {
  expect(Math.abs(before.x - after.x), `${label}.x`).toBeLessThanOrEqual(TOLERANCE);
  expect(Math.abs(before.y - after.y), `${label}.y`).toBeLessThanOrEqual(TOLERANCE);
}

function expectBoxNear(before: Box, after: Box, label: string, axes: Array<keyof Box> = ["x", "y", "width", "height"]): void {
  for (const axis of axes) {
    expect(Math.abs(before[axis] - after[axis]), `${label}.${axis}`).toBeLessThanOrEqual(TOLERANCE);
  }
}

async function runSkeletonCheck(
  page: Page,
  baseURL: string | undefined,
  game: (typeof GAMES)[number],
): Promise<void> {
  await rejectConsent(page);
  const release = await holdIslandsAndData(page);
  await page.goto(`${baseURL}${game.path}`, { waitUntil: "domcontentloaded" });
  await settleFrames(page);
  await expect(page.locator(game.root).first()).toBeAttached();
  await expect(page.locator(".skeleton-region, .map-pilot-loading, [aria-busy='true']").first()).toBeAttached();
  const pending = await anchors(page, game.root);
  const piece = PIECE_FIT[game.id as keyof typeof PIECE_FIT];
  const pendingPieces = piece ? await endBoxes(page, piece.pending) : null;
  release();
  await expect(page.getByTestId("game-board").first()).toBeVisible({ timeout: 45_000 });
  await settleFrames(page);
  const loadedRoot = game.id === "map" ? "#map-game" : game.root;
  const loaded = await anchors(page, loadedRoot);
  expectNear(pending.header, loaded.header, "header");
  expectNear(pending.board, loaded.board, "board");
  if (piece && pendingPieces) {
    const readyPieces = await endBoxes(page, piece.ready);
    expect(pendingPieces.count).toBe(readyPieces.count);
    const uniformHeight =
      game.id !== "timeline"
      && Math.abs(readyPieces.first.height - readyPieces.last.height) <= TOLERANCE;
    const pieceAxes: Array<keyof Box> = uniformHeight
      ? ["x", "y", "width", "height"]
      : ["x", "width"];
    expectBoxNear(pendingPieces.first, readyPieces.first, "first-piece", pieceAxes);
    expectBoxNear(pendingPieces.last, readyPieces.last, "last-piece", pieceAxes);
  }
}

test.describe(`skeleton anchors at ${WIDTH}px`, () => {
  test.use({
    viewport: { width: WIDTH, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  test.setTimeout(90_000);

  for (const game of GAMES) {
    test(`${game.id}: anchors stay within ${TOLERANCE}px`, { tag: LOCAL_BUILD_TAG }, async ({ page, baseURL }) => {
      await runSkeletonCheck(page, baseURL, game);
    });
  }
});
