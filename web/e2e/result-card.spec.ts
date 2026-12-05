import type { Page } from "@playwright/test";
import { RESULT_GUARD_MS } from "../src/components/Results/use-result-action-guard";
import { joinBaseUrl } from "../src/lib/join-base-url";
import { expect, test } from "./fixtures/consent";
import { chooseCode } from "./helpers/code-picks";
import { routeCrosswordDaily } from "./helpers/crossword-daily";
import {
  fixedCodeGroups,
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
import { crossGuard } from "./helpers/guard-clock";

const PHONE = { width: 390, height: 844 } as const;
const SMALL_PHONE = { width: 320, height: 640 } as const;
const COMPACT_PHONE = { width: 360, height: 740 } as const;
const DESKTOP = { width: 1440, height: 900 } as const;

const verdicts: Record<string, string> = {
  grid: "Veja o que encaixava",
  connections: "Veja como se conectam",
  nameGuess: "Quer ver o nome?",
  wordSearch: "Veja onde estavam",
  timeline: "Confira a ordem",
  mapPilot: "Confira a rota",
  strands: "Veja todas as palavras",
  code: "Você quebrou o código!",
  crossword: "Confira as palavras",
};

type Finish = (page: Page) => Promise<void>;

async function giveUp(page: Page) {
  await page.getByTestId("game-board").getByRole("button", { name: "Desistir", exact: true }).click();
  await page.getByRole("button", { name: "Sim, desistir" }).click();
}

const GAMES: { name: string; path: string; serve: (page: Page) => Promise<unknown>; finish: Finish }[] = [
  {
    name: "quiz",
    path: "/pt-br/",
    serve: serveFixedQuiz,
    finish: async (page) => {
      await page.getByTestId("game-start").click();
      await page.getByRole("button", { name: "Desistir", exact: true }).click();
      await page.getByRole("button", { name: "Sim, desistir" }).click();
    },
  },
  { name: "grid", path: "/pt-br/grid/", serve: serveFixedGrid, finish: giveUp },
  { name: "connections", path: "/pt-br/conexoes/", serve: serveFixedConnections, finish: giveUp },
  { name: "nameGuess", path: "/pt-br/adivinhe/", serve: serveFixedNameGuess, finish: giveUp },
  { name: "wordSearch", path: "/pt-br/caca-palavras/", serve: serveFixedWordSearch, finish: giveUp },
  { name: "timeline", path: "/pt-br/linha-do-tempo/", serve: serveFixedTimeline, finish: giveUp },
  { name: "mapPilot", path: "/pt-br/mapa/", serve: serveFixedMap, finish: giveUp },
  { name: "strands", path: "/pt-br/palavras-conectadas/", serve: serveFixedStrands, finish: giveUp },
  {
    name: "code",
    path: "/pt-br/codigo/",
    serve: serveFixedCode,
    finish: async (page) => {
      await chooseCode(page, fixedCodeGroups.secret);
      await page.getByRole("button", { name: "Enviar palpite" }).click();
    },
  },
  {
    name: "crossword",
    path: "/pt-br/cruzadinha/",
    serve: (page) => routeCrosswordDaily(page),
    finish: async (page) => {
      await page.getByTestId("game-board").getByRole("button", { name: "Revelar respostas", exact: true }).click();
      await page.getByRole("button", { name: "Sim, revelar" }).click();
    },
  },
];

async function open(page: Page, baseURL: string | undefined, game: (typeof GAMES)[number]) {
  await game.serve(page);
  await page.goto(joinBaseUrl(baseURL!, game.path));
  await page.evaluate(() => document.fonts.ready);
}

function aboveResult(page: Page) {
  return page.evaluate(() => {
    const result = document.querySelector('[data-testid="game-result"]');
    const shell = document.querySelector('[data-testid="game-shell"]')!;
    const heading = shell.querySelector("h1, .hub-title, .intro h1");
    return {
      heading: heading ? Math.round(heading.getBoundingClientRect().top + scrollY) : null,
      result: result ? Math.round(result.getBoundingClientRect().top + scrollY) : null,
    };
  });
}

test.describe("every game ends on the result card", () => {
  for (const viewport of [PHONE, DESKTOP]) {
    for (const game of GAMES) {
      test(`${game.name} at ${viewport.width}px: card, then share, then the next game`, async ({ page, baseURL }) => {
        await page.setViewportSize(viewport);
        await open(page, baseURL, game);
        const before = await aboveResult(page);
        await game.finish(page);

        const card = page.getByTestId("result-card");
        await expect(card).toBeVisible();
        await expect(card).toHaveClass(new RegExp(`result-card--${game.name}`));
        await expect(card.locator(".result-card-date")).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/);
        const number = card.getByTestId("result-card-number");
        if (await number.count()) await expect(number).toHaveText(/^nº \d+$/);
        await expect(card.getByTestId("result-card-score")).toHaveText(/^(\d+|X)\/\d+/);
        const title = card.getByRole("heading", { level: 2 });
        await expect(title).toHaveAttribute("data-feedback", "result");
        await expect(card).toHaveCSS("animation-name", "result-card-enter");
        await expect(card).toHaveCSS("animation-duration", "0.22s");
        await expect(title).toHaveCSS("animation-name", "none");
        const marks = card.getByTestId("result-card-marks").locator("li");
        if (await marks.count()) {
          const spread = await marks.evaluateAll((items) => {
            const boxes = items.map((item) => item.getBoundingClientRect());
            return { left: Math.min(...boxes.map((box) => box.left)), right: Math.max(...boxes.map((box) => box.right)) };
          });
          const face = (await card.boundingBox())!;
          expect(Math.abs((spread.left + spread.right) / 2 - (face.x + face.width / 2)), "the marks are centered on the card").toBeLessThanOrEqual(6);
        }

        const share = page.getByTestId("game-result").getByRole("button", { name: /^(Copiar|Compartilhar) resultado$/ });
        const next = page.getByTestId("game-result").locator(".daily-next-link");
        await expect(share).toBeVisible();
        await expect(next).toHaveText(/^Próximo: /);
        await expect(title, "the end of the game brings the card title on screen").toBeInViewport({ ratio: 1 });
        await expect(share, "and the share button under the card").toBeInViewport({ ratio: 1 });
        const bar = page.locator(".game-actions").filter({ has: card });
        if (await bar.count()) {
          await expect(bar, "the bar that holds the card no longer sticks over the board").not.toHaveCSS("position", "sticky");
          const grid = page.getByTestId("game-board").locator(".word-search-grid");
          if (await grid.count()) {
            const barBox = (await bar.boundingBox())!;
            const gridBox = (await grid.boundingBox())!;
            expect(barBox.y, "the bar sits under the revealed grid").toBeGreaterThanOrEqual(gridBox.y + gridBox.height - 1);
          }
        }
        if (game.name === "wordSearch") {
          await expect(bar, "giving up is not a win").not.toHaveClass(/is-correct/);
          const colors = await bar.evaluate((el) => {
            const probe = document.createElement("div");
            probe.style.background = "var(--color-success-bg)";
            document.body.append(probe);
            const success = getComputedStyle(probe).backgroundColor;
            probe.remove();
            return { bar: getComputedStyle(el).backgroundColor, success };
          });
          expect(colors.bar).not.toBe(colors.success);
        }
        const cardBox = (await card.boundingBox())!;
        const shareBox = (await share.boundingBox())!;
        const nextBox = (await next.boundingBox())!;
        const besideCard = shareBox.x >= cardBox.x + cardBox.width - 1;
        expect(besideCard || cardBox.y + cardBox.height <= shareBox.y + 1, "the share sits under the card, or beside it on a wide quiz").toBe(true);
        expect(shareBox.y + shareBox.height, "the next game sits under the share").toBeLessThanOrEqual(nextBox.y + 1);
        expect(cardBox.x).toBeGreaterThanOrEqual(0);
        expect(cardBox.x + cardBox.width).toBeLessThanOrEqual(viewport.width);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

        const after = await aboveResult(page);
        if (game.name !== "quiz") expect(after.heading, "the end of the game moves nothing above it").toBe(before.heading);
        const onScreen = await page.evaluate(() => {
          const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
          return { card: rect('[data-testid="result-card"]').top, next: rect(".daily-next-link").bottom, height: innerHeight };
        });
        expect(onScreen.card, "the end of the game leaves the top of the card on screen, not scrolled past").toBeGreaterThanOrEqual(0);
        const verdict = verdicts[game.name];
        if (verdict) {
          await expect(page.getByTestId("result-card").getByRole("heading", { name: verdict })).toBeVisible();
        }
        if (game.name === "connections") {
          const archive = page.getByRole("link", { name: "Jogar dias anteriores" });
          await expect(archive).toHaveCount(1);
          await expect(page.getByTestId("end-actions").getByRole("link", { name: "Jogar dias anteriores" })).toBeVisible();
          await expect(page.locator(".connections-page .game-archive-link")).toBeHidden();
        }
        if (game.name === "mapPilot") {
          const report = page.getByRole("link", { name: "Esta resposta está errada?" });
          await expect(report).toBeVisible();
          const body = new URL((await report.getAttribute("href"))!).searchParams.get("body");
          const toggle = page.getByTestId("end-actions").getByRole("button", { name: /^(Ver|Ocultar) fonte$/ });
          await crossGuard(page, RESULT_GUARD_MS + 50);
          await toggle.click();
          const revision = new URL((await page.locator(".map-pilot-review .source-citation-link[href*=oldid]").first().getAttribute("href"))!);
          expect(body).toContain(revision.href);
          await toggle.click();
          await expect(toggle).toHaveAttribute("aria-expanded", "false");
        }

        if (game.name === "grid" || game.name === "mapPilot") {
          expect(onScreen.card, "giving up leaves the card above the fold").toBeLessThan(onScreen.height);
          if (viewport.width < 600) expect(onScreen.next, "and the next game on the first screen of a phone").toBeLessThanOrEqual(onScreen.height);
        }

        const viewSource = page.getByTestId("end-actions").getByRole("button", { name: "Ver fonte", exact: true });
        if (await viewSource.count()) {
          await crossGuard(page, RESULT_GUARD_MS + 50);
          const closed = (await viewSource.boundingBox())!;
          await viewSource.click();
          const hideSource = page.getByTestId("end-actions").getByRole("button", { name: "Ocultar fonte", exact: true });
          await expect(hideSource).toHaveAttribute("aria-expanded", "true");
          const open = (await hideSource.boundingBox())!;
          expect(Math.abs(open.width - closed.width), "Ver fonte and Ocultar fonte keep the button's width").toBeLessThanOrEqual(0.5);
          expect(Math.abs(open.x - closed.x), "and its place in the row").toBeLessThanOrEqual(0.5);
        }
      });
    }
  }

  test("the card keeps its frame and source actions in forced colors", async ({ page, baseURL }) => {
    const game = GAMES.find((entry) => entry.name === "mapPilot")!;
    await open(page, baseURL, game);
    await game.finish(page);
    const face = page.locator(".result-card-face");
    const rim = () => face.evaluate((el) => {
      const style = getComputedStyle(el, "::after");
      return { display: style.display, border: style.borderTopWidth, inset: style.top };
    });
    expect(await rim()).toMatchObject({ border: "1px", inset: "4px" });
    await crossGuard(page, RESULT_GUARD_MS + 50);
    await page.getByTestId("end-actions").getByRole("button", { name: "Ver fonte", exact: true }).click();
    const link = page.locator(".map-pilot-review .source-citation-link").first();
    await expect(link).toHaveText("Abrir fonte");
    await expect(link).toHaveAccessibleName(/^Abrir fonte · .+ · .+$/);
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await page.emulateMedia({ forcedColors: "active" });
    expect((await rim()).display).toBe("none");
    await expect(link).toHaveCSS("outline-width", "1px");
  });

  test("the card fits a 320px phone", async ({ page, baseURL }) => {
    await page.setViewportSize(SMALL_PHONE);
    const game = GAMES.find((entry) => entry.name === "quiz")!;
    await open(page, baseURL, game);
    await game.finish(page);
    const card = page.getByTestId("result-card");
    await expect(card).toBeVisible();
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(SMALL_PHONE.width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("a restored result stays still and the card does not move on reload", async ({ page, baseURL }) => {
    await page.setViewportSize(PHONE);
    const game = GAMES.find((entry) => entry.name === "connections")!;
    await open(page, baseURL, game);
    await game.finish(page);
    await expect(page.getByTestId("result-card")).toBeVisible();
    await page.reload();
    const card = page.getByTestId("result-card");
    await expect(card).toBeVisible();
    await expect(card).not.toHaveClass(/result-card--enter/);
    await expect(card.getByRole("heading", { level: 2 })).not.toHaveAttribute("data-feedback");
    const first = (await card.boundingBox())!.y;
    await page.waitForTimeout(400);
    expect((await card.boundingBox())!.y).toBe(first);
  });

  for (const reduced of [false, true]) {
    test(`the card below the fold scrolls into view ${reduced ? "at once with reduced motion" : "smoothly"}`, async ({ page, baseURL }) => {
      if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize(PHONE);
      await page.addInitScript(() => {
        const calls: unknown[] = [];
        Object.assign(window, { __reveals: calls });
        const original = Element.prototype.scrollIntoView;
        Element.prototype.scrollIntoView = function (options) {
          if (this.closest(".game-actions")) calls.push(options);
          original.call(this, options);
        };
      });
      const game = GAMES.find((entry) => entry.name === "crossword")!;
      await open(page, baseURL, game);
      await game.finish(page);
      await expect(page.getByTestId("end-actions-share")).toBeInViewport({ ratio: 1 });
      const reveals = await page.evaluate(() => (window as unknown as { __reveals: ScrollIntoViewOptions[] }).__reveals);
      expect(reveals.length).toBeGreaterThan(0);
      for (const options of reveals) expect(options.behavior).toBe(reduced ? "auto" : "smooth");
    });
  }

  test("with reduced motion the card only fades", async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(PHONE);
    const game = GAMES.find((entry) => entry.name === "grid")!;
    await open(page, baseURL, game);
    await game.finish(page);
    const card = page.getByTestId("result-card");
    await expect(card).toHaveCSS("animation-name", "result-card-fade");
  });
});

test.describe("the quiz review", () => {
  test.use({ viewport: PHONE });

  test("opens compact on the mistakes with a filter, a source per item and a quiet report link", async ({ page, baseURL }) => {
    const game = GAMES.find((entry) => entry.name === "quiz")!;
    await open(page, baseURL, game);
    await page.getByTestId("game-start").click();
    await page.locator(".quiz-round input[type=radio]").first().check({ force: true });
    await page.getByRole("button", { name: "Responder" }).click();
    await page.getByRole("button", { name: "Desistir", exact: true }).click();
    await page.getByRole("button", { name: "Sim, desistir" }).click();

    const review = page.locator(".quiz-review");
    await expect(review.getByRole("heading", { name: "Suas respostas" })).toBeVisible();
    const items = review.locator(".quiz-review-item");
    const filter = review.getByTestId("review-filter");
    if (await filter.count()) {
      await expect(filter.getByRole("button", { name: "Só os erros" })).toHaveAttribute("aria-pressed", "true");
      const wrong = await items.count();
      await filter.getByRole("button", { name: "Todas" }).click();
      expect(await items.count()).toBeGreaterThan(wrong);
    }
    await expect(items).toHaveCount(10);
    await expect(items.first().getByText("Ver fonte")).toBeVisible();
    await expect(items.first().getByTestId("review-report")).toHaveText("Esta resposta está errada?");
    await expect(page.getByTestId("end-actions-report")).toHaveCount(0);
  });
});

test.describe("coming back home with today's quiz done", () => {
  test.use({ viewport: COMPACT_PHONE });

  test("shows the hub with the quiz done and opens the full result only on request", async ({ page, baseURL }) => {
    const game = GAMES.find((entry) => entry.name === "quiz")!;
    await open(page, baseURL, game);
    await game.finish(page);
    await expect(page.getByTestId("result-card")).toBeVisible();

    await page.goto(joinBaseUrl(baseURL!, "/pt-br/"));
    await page.evaluate(() => document.fonts.ready);
    const done = page.getByTestId("quiz-feature-done");
    await expect(done).toBeVisible();
    await expect(done.getByTestId("quiz-feature-done-score")).toHaveText(/Feito hoje · 0\/10/);
    const score = done.getByTestId("quiz-feature-done-score");
    const button = done.getByRole("button", { name: "Ver resultado" });
    const icon = done.locator(".game-icon").first();
    await expect(icon).toBeVisible();
    expect(await score.evaluate((el) => {
      const range = document.createRange();
      const text = Array.from(el.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
      range.selectNodeContents(text ?? el);
      const textRows = new Set(Array.from(range.getClientRects())
        .filter((rect) => rect.width > 0 && rect.height > 0)
        .map((rect) => rect.top));
      return textRows.size;
    })).toBe(1);
    const scoreBox = (await score.boundingBox())!;
    const iconBox = (await icon.boundingBox())!;
    const buttonBox = (await button.boundingBox())!;
    expect(buttonBox.y).toBeGreaterThanOrEqual(scoreBox.y + scoreBox.height);
    expect(buttonBox.x).toBeCloseTo(iconBox.x, 0);
    expect(buttonBox.height).toBeGreaterThanOrEqual(44);

    await expect(page.getByTestId("result-card")).toHaveCount(0);
    await expect(page.locator(".hub-title")).toBeVisible();
    const grid = page.getByTestId("hub-game-grid");
    await expect(grid).toBeInViewport();

    await done.getByRole("button", { name: "Ver resultado" }).click();
    await expect(page.getByTestId("result-card")).toBeVisible();
    await expect(page.getByTestId("quiz-score-reading")).toBeFocused();
  });
});

test.describe("timeline action bar on a phone", () => {
  for (const viewport of [PHONE, { width: 360, height: 740 }]) {
    test(`at ${viewport.width}px Check order takes the first row and Give up keeps its width under it`, async ({ page, baseURL }) => {
      await page.setViewportSize(viewport);
      await open(page, baseURL, GAMES.find((entry) => entry.name === "timeline")!);
      const bar = page.locator(".timeline-controls");
      const submit = bar.getByRole("button", { name: "Verificar ordem" });
      const quit = bar.getByRole("button", { name: "Desistir", exact: true });
      const [barBox, submitBox, quitBox] = await Promise.all([bar.boundingBox(), submit.boundingBox(), quit.boundingBox()]);
      expect(submitBox!.y + submitBox!.height).toBeLessThanOrEqual(quitBox!.y);
      expect(submitBox!.width).toBeGreaterThan(barBox!.width - 2 * 24);
      expect(quitBox!.width).toBeLessThan(submitBox!.width / 2);
      expect(quitBox!.height).toBeGreaterThanOrEqual(44);
      expect(barBox!.height).toBeLessThan(130);
    });
  }
});

test.describe("code groups how to play", () => {
  test("the same-sequence note lives in How to play, not above the board", async ({ page, baseURL }) => {
    await page.setViewportSize(PHONE);
    await open(page, baseURL, GAMES.find((entry) => entry.name === "code")!);
    const note = "A sequência é a mesma em todas as partidas do dia.";
    await expect(page.getByTestId("game-board").getByText(note)).toHaveCount(0);
    await page.locator(".how-to-play summary").click();
    await expect(page.locator(".how-to-play").getByText(note)).toBeVisible();
  });
});
