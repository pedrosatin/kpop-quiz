import type { Page } from "@playwright/test";
import { joinBaseUrl } from "../src/lib/join-base-url";
import { expect, test } from "./fixtures/consent";
import { routeCrosswordDaily } from "./helpers/crossword-daily";
import {
  serveFixedCode,
  serveFixedConnections,
  serveFixedGrid,
  serveFixedMap,
  serveFixedNameGuess,
  serveFixedQuiz,
  serveFixedStrands,
  serveFixedTimeline,
  serveFixedWordSearch,
} from "./helpers/fixed-daily";

const PHONE = { width: 390, height: 844 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;

async function giveUp(page: Page) {
  await page.getByTestId("game-board").getByRole("button", { name: "Desistir", exact: true }).click();
  await page.getByRole("button", { name: "Sim, desistir" }).click();
}

interface Game {
  name: string;
  path: string;
  serve: (page: Page) => Promise<unknown>;
  start?: (page: Page) => Promise<void>;
  board: string;
  bar: string;
  primary: boolean;
  oneRow?: boolean;
  finish: (page: Page) => Promise<void>;
}

const BAR = "main .game-actions:visible";

const GAMES: Game[] = [
  {
    name: "quiz",
    path: "/pt-br/",
    serve: serveFixedQuiz,
    start: (page) => page.getByTestId("game-start").click(),
    board: ".quiz-question-card",
    bar: BAR,
    primary: true,
    finish: async (page) => {
      await page.getByRole("button", { name: "Desistir", exact: true }).click();
      await page.getByRole("button", { name: "Sim, desistir" }).click();
    },
  },
  { name: "grid", path: "/pt-br/grid/", serve: serveFixedGrid, board: "[role=grid]", bar: BAR, primary: false, finish: giveUp },
  { name: "connections", path: "/pt-br/conexoes/", serve: serveFixedConnections, board: ".connections-board", bar: BAR, primary: true, finish: giveUp },
  { name: "nameGuess", path: "/pt-br/adivinhe/", serve: serveFixedNameGuess, board: ".name-guess-play", bar: ".virtual-keyboard", primary: false, finish: giveUp },
  { name: "wordSearch", path: "/pt-br/caca-palavras/", serve: serveFixedWordSearch, board: ".word-search-grid", bar: BAR, primary: false, finish: giveUp },
  { name: "timeline", path: "/pt-br/linha-do-tempo/", serve: serveFixedTimeline, board: ".timeline-board-list", bar: BAR, primary: true, finish: giveUp },
  { name: "mapPilot", path: "/pt-br/mapa/", serve: serveFixedMap, board: ".map-pilot-map-wrap", bar: BAR, primary: true, finish: giveUp },
  { name: "strands", path: "/pt-br/palavras-conectadas/", serve: serveFixedStrands, board: ".word-search-board", bar: BAR, primary: true, oneRow: true, finish: giveUp },
  { name: "code", path: "/pt-br/codigo/", serve: serveFixedCode, board: ".code-chips", bar: BAR, primary: true, finish: giveUp },
  {
    name: "crossword",
    path: "/pt-br/cruzadinha/",
    serve: (page) => routeCrosswordDaily(page),
    board: ".crossword-board",
    bar: BAR,
    primary: true,
    finish: async (page) => {
      await page.getByTestId("game-board").getByRole("button", { name: "Revelar respostas", exact: true }).click();
      await page.getByRole("button", { name: "Sim, revelar" }).click();
    },
  },
];

async function open(page: Page, baseURL: string | undefined, game: Game) {
  await game.serve(page);
  await page.goto(joinBaseUrl(baseURL!, game.path));
  await page.evaluate(() => document.fonts.ready);
  await game.start?.(page);
  await expect(page.locator("main .skeleton-region")).toHaveCount(0);
  await expect(page.locator(game.board).first()).toBeVisible();
}

function barButtons(page: Page, game: Game) {
  return page.locator(game.bar).first().evaluate((bar) => {
    const buttons = [...bar.querySelectorAll<HTMLElement>(".btn")].filter((button) => button.offsetParent !== null);
    const box = (element: Element) => element.getBoundingClientRect();
    const visual = [...buttons].toSorted((a, b) => (Math.abs(box(a).top - box(b).top) > 4 ? box(a).top - box(b).top : box(a).left - box(b).left));
    const style = getComputedStyle(bar);
    const inner = { left: box(bar).left + parseFloat(style.paddingLeft), right: box(bar).right - parseFloat(style.paddingRight) };
    const primary = buttons.find((button) => button.classList.contains("btn-primary"));
    return {
      inDomOrder: buttons.map((button) => button.textContent),
      inVisualOrder: visual.map((button) => button.textContent),
      first: buttons[0]?.classList.contains("btn-primary") ?? false,
      primary: primary ? { left: box(primary).left - inner.left, right: inner.right - box(primary).right } : null,
      rows: new Set(buttons.map((button) => Math.round(box(button).top / 8))).size,
      othersGrow: buttons.filter((button) => button !== primary).map((button) => getComputedStyle(button).flexGrow),
    };
  });
}

test.describe("one action bar for every game", () => {
  for (const game of GAMES) {
    test(`${game.name} at 1440px: the bar sits under the board and the card ends in the shared column`, async ({ page, baseURL }) => {
      await page.setViewportSize(DESKTOP);
      await open(page, baseURL, game);
      const board = (await page.locator(game.board).first().boundingBox())!;
      const bar = (await page.locator(game.bar).first().boundingBox())!;
      expect(bar.y, "the bar starts below the board").toBeGreaterThanOrEqual(board.y + board.height - 1);
      if (game.bar === BAR) {
        await expect(page.locator(BAR).first()).toHaveCSS("position", "sticky");
        await expect(page.locator(".game-layout-side .game-actions")).toHaveCount(0);
      }

      await game.finish(page);
      const card = page.getByTestId("result-card");
      await expect(card).toBeVisible();
      const geometry = await card.evaluate((element) => {
        const box = element.getBoundingClientRect();
        return { center: box.left + box.width / 2, width: (element as HTMLElement).offsetWidth, max: parseFloat(getComputedStyle(element).maxWidth), viewport: innerWidth };
      });
      expect(Math.abs(geometry.center - geometry.viewport / 2), "the card is centered on the page").toBeLessThanOrEqual(4);
      expect(geometry.width).toBe(geometry.max);
      const actions = (await page.getByTestId("end-actions").boundingBox())!;
      expect(Math.abs(actions.x + actions.width / 2 - DESKTOP.width / 2)).toBeLessThanOrEqual(4);
      expect(actions.width).toBeLessThanOrEqual(384);
    });

    test(`${game.name} at 390px: primary first and full width, Tab follows the bar on screen`, async ({ page, baseURL }) => {
      await page.setViewportSize(PHONE);
      await open(page, baseURL, game);
      const buttons = await barButtons(page, game);
      expect(buttons.inDomOrder).toEqual(buttons.inVisualOrder);
      if (!game.primary) return;
      expect(buttons.first, "the primary is the first button of the bar").toBe(true);
      expect(Math.abs(buttons.primary!.left)).toBeLessThanOrEqual(1);
      if (game.oneRow) {
        expect(buttons.rows, "the buttons share one row").toBe(1);
        expect(buttons.othersGrow.every((grow) => grow === "0"), "only the primary grows").toBe(true);
        return;
      }
      expect(Math.abs(buttons.primary!.right)).toBeLessThanOrEqual(1);
    });
  }
});
