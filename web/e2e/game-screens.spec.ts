import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { joinBaseUrl } from "../src/lib/join-base-url";
import { expect, test } from "./fixtures/consent";
import { pilotBoard, routeCrosswordDaily } from "./helpers/crossword-daily";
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
const SMALL_PHONE = { width: 360, height: 740 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;

const GAME_PAGES = [
  { pt: "/pt-br/grid/", en: "/en/grid/", serve: serveFixedGrid },
  { pt: "/pt-br/conexoes/", en: "/en/connections/", serve: serveFixedConnections },
  { pt: "/pt-br/adivinhe/", en: "/en/guess/", serve: serveFixedNameGuess },
  { pt: "/pt-br/caca-palavras/", en: "/en/word-search/", serve: serveFixedWordSearch },
  { pt: "/pt-br/linha-do-tempo/", en: "/en/timeline/", serve: serveFixedTimeline },
  { pt: "/pt-br/mapa/", en: "/en/map/", serve: serveFixedMap },
  { pt: "/pt-br/palavras-conectadas/", en: "/en/strands/", serve: serveFixedStrands },
  { pt: "/pt-br/codigo/", en: "/en/code/", serve: serveFixedCode },
  { pt: "/pt-br/cruzadinha/", en: "/en/crossword/", serve: (page: Page) => routeCrosswordDaily(page) },
] as const;

async function open(page: Page, baseURL: string | undefined, path: string, serve?: (page: Page) => Promise<unknown>) {
  if (serve) await serve(page);
  await page.goto(joinBaseUrl(baseURL!, path));
  await page.evaluate(() => document.fonts.ready);
}

function introLayout(page: Page) {
  return page.locator("section.intro").evaluate((intro) => {
    const kicker = intro.querySelector<HTMLElement>(".kicker")!;
    const summary = intro.querySelector<HTMLElement>(".how-to-play summary")!;
    const range = document.createRange();
    range.selectNodeContents(kicker);
    const text = range.getBoundingClientRect();
    const help = summary.getBoundingClientRect();
    return {
      bottom: intro.getBoundingClientRect().bottom,
      kickerLines: Math.round(kicker.getBoundingClientRect().height / parseFloat(getComputedStyle(kicker).lineHeight)),
      kickerCut: kicker.scrollWidth > kicker.clientWidth,
      gapToHelp: help.left - text.right,
      help: { width: help.width, height: help.height, open: (summary.parentElement as HTMLDetailsElement).open },
      h1: intro.querySelector("h1")!.textContent,
    };
  });
}

test.describe("compact game intro", () => {
  for (const viewport of [PHONE, SMALL_PHONE]) {
    for (const game of GAME_PAGES) {
      for (const path of [game.pt, game.en]) {
        test(`${path} at ${viewport.width}px: title, one support line and How to play end above 160px`, async ({ page, baseURL }) => {
          await page.setViewportSize(viewport);
          await open(page, baseURL, path, game.serve);
          const layout = await introLayout(page);
          expect(layout.h1).toBeTruthy();
          expect(layout.kickerLines).toBe(1);
          expect(layout.kickerCut, "support line cut by the ellipsis").toBe(false);
          expect(layout.gapToHelp).toBeGreaterThanOrEqual(4);
          expect(layout.help.open).toBe(false);
          expect(layout.help.width).toBeGreaterThanOrEqual(44);
          expect(layout.help.height).toBeGreaterThanOrEqual(36);
          expect(layout.bottom).toBeLessThan(160);
        });
      }
    }
  }

  test("How to play keeps the intro sentence and the steps one tap away", async ({ page, baseURL }) => {
    await page.setViewportSize(PHONE);
    await open(page, baseURL, "/pt-br/conexoes/", serveFixedConnections);
    const steps = page.locator(".how-to-play-panel");
    await expect(steps).toBeHidden();
    await page.getByText("Como jogar", { exact: true }).click();
    await expect(steps.locator(".how-to-play-lead")).toContainText("Separe os 16 grupos");
    await expect(steps.locator("li").first()).toBeVisible();
  });

  test("desktop intro ends above 160px too", async ({ page, baseURL }) => {
    await page.setViewportSize(DESKTOP);
    await open(page, baseURL, "/pt-br/grid/", serveFixedGrid);
    expect((await introLayout(page)).bottom).toBeLessThan(160);
  });
});

async function expectTertiary(button: Locator) {
  const style = await button.evaluate((element) => {
    const cs = getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    return { background: cs.backgroundColor, underline: cs.textDecorationLine, height: rect.height, width: rect.width };
  });
  expect(style.background).toBe("rgba(0, 0, 0, 0)");
  expect(style.underline).toContain("underline");
  expect(style.height).toBeGreaterThanOrEqual(44);
  expect(style.width).toBeGreaterThanOrEqual(44);
}

test.describe("give up is a tertiary text action", () => {
  test.use({ viewport: PHONE });

  for (const game of GAME_PAGES.filter((entry) => entry.pt !== "/pt-br/codigo/")) {
    test(`${game.pt}: give up or reveal reads as text with a 44px target`, async ({ page, baseURL }) => {
      await open(page, baseURL, game.pt, game.serve);
      const name = game.pt === "/pt-br/cruzadinha/" ? "Revelar respostas" : "Desistir";
      const button = page.getByTestId("game-board").getByRole("button", { name, exact: true });
      await expect(button).toBeVisible();
      await expectTertiary(button);
    });
  }

  test("/pt-br/: the quiz give up reads as text with a 44px target", async ({ page, baseURL }) => {
    await serveFixedQuiz(page);
    await page.goto(joinBaseUrl(baseURL!, "/pt-br/"));
    await page.getByTestId("game-start").click();
    const button = page.getByRole("button", { name: "Desistir", exact: true });
    await expect(button).toBeVisible();
    await expectTertiary(button);
  });
});

test.describe("name guess high-contrast switch", () => {
  test.use({ viewport: PHONE });

  test("is a quiet switch that still flips the colors and survives a reload", async ({ page, baseURL }) => {
    await open(page, baseURL, "/pt-br/adivinhe/", serveFixedNameGuess);
    const toggle = page.getByRole("button", { name: "Cores de alto contraste" });
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    const knob = () => toggle.evaluate((element) => getComputedStyle(element, "::after").transform);
    const off = await knob();
    expect(await toggle.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".name-guess")).toHaveAttribute("data-contrast", "high");
    await expect.poll(knob).not.toBe(off);
    expect(await toggle.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    await page.reload();
    await expect(page.getByRole("button", { name: "Cores de alto contraste" })).toHaveAttribute("aria-pressed", "true");
  });
});

function brokenHeaderWords(page: Page) {
  return page.locator(".grid-board-table").evaluate((table) => {
    const broken: string[] = [];
    for (const span of table.querySelectorAll(".grid-col-header span, .grid-row-header span")) {
      const node = span.firstChild;
      if (!node || node.nodeType !== Node.TEXT_NODE) continue;
      const text = node.textContent ?? "";
      for (const match of text.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, match.index!);
        range.setEnd(node, match.index! + match[0].length);
        const tops = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
        if (tops.size > 1) broken.push(match[0]);
      }
    }
    return broken;
  });
}

test.describe("grid headers", () => {
  for (const viewport of [SMALL_PHONE, PHONE]) {
    for (const path of ["/pt-br/grid/", "/en/grid/"]) {
      test(`${path} at ${viewport.width}px never splits a name across lines`, async ({ page, baseURL }) => {
        await page.setViewportSize(viewport);
        await open(page, baseURL, path, serveFixedGrid);
        await expect(page.locator(".grid-col-header")).toHaveCount(3);
        await expect(page.locator(".grid-col-header").first()).toHaveCSS("hyphens", "manual");
        expect(await brokenHeaderWords(page)).toEqual([]);
        const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
        expect(fits).toBe(true);
      });
    }
  }

  test("a header shows YG Entertainment without a hyphen at 360px", async ({ page, baseURL }) => {
    await page.setViewportSize(SMALL_PHONE);
    await serveFixedGrid(page);
    await page.goto(joinBaseUrl(baseURL!, "/pt-br/grid/"));
    await page.locator(".grid-col-header .criterion-label").first().evaluate((label) => { label.textContent = "YG Entertainment"; });
    expect(await brokenHeaderWords(page)).toEqual([]);
  });
});

const sixColumnBoard = JSON.parse(readFileSync(new URL("../public/data/crossword.2026-12-01.json", import.meta.url), "utf8")).puzzle;

function gridFit(page: Page) {
  return page.locator(".crossword-grid").evaluate((grid) => ({
    cols: getComputedStyle(grid).gridTemplateColumns.split(" ").length,
    scrolls: grid.scrollWidth > grid.clientWidth + 1,
    page: document.documentElement.scrollWidth <= innerWidth,
    square: Math.min(...[...grid.querySelectorAll("input")].map((input) => input.getBoundingClientRect().width)),
  }));
}

test.describe("crossword on a phone", () => {
  for (const [name, board, viewport] of [
    ["6 columns at 360px", sixColumnBoard, SMALL_PHONE],
    ["7 columns at 390px", { ...pilotBoard, cols: 7 }, PHONE],
  ] as const) {
    test(`${name}: the whole grid fits without cutting the last column`, async ({ page, baseURL }) => {
      await page.setViewportSize(viewport);
      await routeCrosswordDaily(page, board);
      await page.goto(joinBaseUrl(baseURL!, "/pt-br/cruzadinha/"));
      await expect(page.locator("#crossword input").first()).toBeVisible();
      const fit = await gridFit(page);
      expect(fit.cols).toBe(board.cols);
      expect(fit.scrolls).toBe(false);
      expect(fit.page).toBe(true);
      expect(fit.square).toBeGreaterThanOrEqual(44);
    });
  }

  test("only the focused square gets the strong outline; the word keeps a fill", async ({ page, baseURL }) => {
    await page.setViewportSize(PHONE);
    await routeCrosswordDaily(page);
    await page.goto(joinBaseUrl(baseURL!, "/pt-br/cruzadinha/"));
    await page.locator("#crossword input").first().focus();
    const marks = await page.locator(".crossword-grid").evaluate((grid) => {
      const selected = [...grid.querySelectorAll<HTMLElement>(".crossword-cell.selected")];
      const focused = document.activeElement as HTMLElement;
      return {
        words: selected.length,
        outlinedCells: selected.filter((cell) => getComputedStyle(cell).outlineStyle !== "none").length,
        focusOutline: parseFloat(getComputedStyle(focused).outlineWidth),
        filled: selected.every((cell) => getComputedStyle(cell).backgroundColor !== getComputedStyle(grid.querySelector(".crossword-cell:not(.selected)") ?? cell).backgroundColor),
      };
    });
    expect(marks.words).toBeGreaterThan(1);
    expect(marks.outlinedCells).toBe(0);
    expect(marks.focusOutline).toBeGreaterThanOrEqual(3);
    expect(marks.filled).toBe(true);
  });
});

test.describe("Stray Kids page", () => {
  for (const path of ["/pt-br/stray-kids/", "/en/stray-kids/"]) {
    test(`${path} opens on the games and keeps facts and sources below`, async ({ page, baseURL }) => {
      await page.setViewportSize(PHONE);
      await page.goto(joinBaseUrl(baseURL!, path));
      const order = await page.getByTestId("group-page-body").evaluate((body) =>
        [...body.querySelectorAll(":scope > section > h2")].map((heading) => heading.id));
      expect(order.slice(0, 2)).toEqual(["group-quiz-heading", "group-word-search-heading"]);
      expect(order.indexOf("group-facts-heading")).toBeGreaterThan(order.indexOf("group-about-heading"));
      expect(order).toContain("group-sources-heading");
      const facts = page.locator(".group-fact-list a");
      expect(await facts.count()).toBeGreaterThanOrEqual(3);
      await expect(facts.first()).toHaveAttribute("href", /oldid=\d+/);
      const start = await page.getByTestId("group-quiz-start").boundingBox();
      expect(start!.y).toBeLessThan(PHONE.height);
      await expect(page.getByTestId("group-page-body").getByText(/Dez perguntas sobre discografia|Ten questions about discography/)).toHaveCount(1);
    });
  }

  test("the embedded games keep their bars in the flow, so none sits over another game or the banner", async ({ page, baseURL }) => {
    await page.setViewportSize(PHONE);
    await page.goto(joinBaseUrl(baseURL!, "/pt-br/stray-kids/"));
    await page.getByTestId("group-quiz-start").getByRole("button").click();
    await expect(page.getByTestId("group-quiz").getByTestId("game-board")).toBeVisible();
    await expect(page.getByTestId("group-word-search").getByTestId("game-board")).toBeVisible();
    const positions = await page.locator(".group-page-body .game-actions").evaluateAll((bars) => bars.map((bar) => getComputedStyle(bar).position));
    expect(positions.length).toBeGreaterThanOrEqual(2);
    expect(new Set(positions)).toEqual(new Set(["static"]));
  });
});

test.describe("code groups by touch", () => {
  test("the next empty position still shows the keyboard focus ring", async ({ page, baseURL }) => {
    await open(page, baseURL, "/pt-br/codigo/", serveFixedCode);
    const next = page.locator(".code-slot.is-next");
    await expect(next).toHaveCSS("outline-style", "dashed");
    await page.locator(".how-to-play summary").focus();
    for (let step = 0; step < 12 && !(await next.evaluate((element) => element === document.activeElement)); step += 1) {
      await page.keyboard.press("Tab");
    }
    await expect(next).toBeFocused();
    await expect(next).toHaveCSS("outline-style", "solid");
  });

  for (const viewport of [{ width: 320, height: 640 }, SMALL_PHONE, PHONE, { width: 800, height: 900 }]) {
    test(`at ${viewport.width}px the chips stay put after a tap and the loading state reserves the board`, async ({ page, baseURL }) => {
      await page.setViewportSize(viewport);
      await page.route("**/data/**", () => {});
      await page.goto(joinBaseUrl(baseURL!, "/pt-br/codigo/"), { waitUntil: "domcontentloaded" });
      await page.evaluate(() => document.fonts.ready);
      const game = page.locator("#code-groups");
      await expect(game).toHaveAttribute("aria-busy", "true");
      const reserved = await game.evaluate((element) => element.getBoundingClientRect().height);

      await page.unrouteAll({ behavior: "ignoreErrors" });
      await open(page, baseURL, "/pt-br/codigo/", serveFixedCode);
      const chips = page.locator(".code-chip");
      await expect(chips.first()).toBeVisible();
      const loaded = await game.evaluate((element) => element.getBoundingClientRect().height);
      expect(Math.abs(loaded - reserved)).toBeLessThanOrEqual(4);

      const boxes = () => chips.evaluateAll((elements) => elements.map((element) => {
        const rect = element.getBoundingClientRect();
        return [rect.x, rect.y, rect.width, rect.height].map(Math.round).join(",");
      }));
      const before = await boxes();
      await chips.nth(2).click();
      await expect(chips.nth(2)).toHaveAttribute("aria-pressed", "true");
      expect(await boxes()).toEqual(before);
      await expect(page.locator(".code-slot.is-next")).toHaveAttribute("data-slot", "1");
    });
  }
});
