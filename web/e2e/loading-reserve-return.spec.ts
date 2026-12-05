import { expect, test, type Page } from "@playwright/test";
import { CONSENT_STORAGE_KEY } from "../src/components/Consent/ConsentBanner";
import { chooseCode } from "./helpers/code-picks";
import { routeCrosswordDaily } from "./helpers/crossword-daily";
import { fixedCodeGroups, serveFixedCode, serveFixedConnections, serveFixedGrid, serveFixedMap, serveFixedNameGuess } from "./helpers/fixed-daily";
import { observeLayoutShift, readLayoutShift, settleFrames } from "./helpers/layout-shift";
import { listArchiveDates } from "../src/data/archive-dates";
import { nameGuessArchiveReserve } from "../src/data/name-guess-reserve";

const archiveDay = listArchiveDates("nameGuess")[0]!;
const dayAfterArchive = new Date(`${archiveDay}T18:00:00.000Z`);
dayAfterArchive.setUTCDate(dayAfterArchive.getUTCDate() + 1);

for (const viewport of [{ width: 390, height: 844 }, { width: 1024, height: 768 }, { width: 1440, height: 900 }]) {
  for (const returning of [false, true]) {
    test(`Adivinhe reserva no carregamento a altura do tabuleiro do dia (${viewport.width}px${returning ? ", com escolha de cookies salva" : ""})`, async ({ page, baseURL }) => {
      expect(nameGuessArchiveReserve(archiveDay)).toBeDefined();
      if (returning) await page.addInitScript((key) => localStorage.setItem(key, "rejected"), CONSENT_STORAGE_KEY);
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(dayAfterArchive);
      const url = `${baseURL}/pt-br/adivinhe/arquivo/${archiveDay}/`;
      const game = page.locator("#name-guess");

      await page.route("**/data/**", () => {});
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await expect(game).toHaveAttribute("aria-busy", "true");
      const reserved = await game.evaluate((element) => element.getBoundingClientRect().height);

      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.goto(url);
      await expect(page.getByTestId("game-board")).toBeVisible();
      const board = await game.evaluate((element) => element.getBoundingClientRect().height);
      expect(Math.abs(board - reserved)).toBeLessThanOrEqual(1);
    });
  }
}

test("Conexões reserva o resultado de quem já terminou a partida de hoje", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.clock.setFixedTime(new Date("2026-12-03T18:00:00.000Z"));
  await page.route("**/data/**", () => {});
  const game = page.locator(".connections-loading");

  await page.goto(`${baseURL}/pt-br/conexoes/`, { waitUntil: "domcontentloaded" });
  await expect(game).toBeVisible();
  const fresh = await game.evaluate((element) => element.getBoundingClientRect().height);
  await expect(page.locator("html")).not.toHaveAttribute("data-daily-done");

  await page.evaluate(() => localStorage.setItem("kpop-match-recorded-connections-daily-2026-12-03", "1"));
  await page.goto(`${baseURL}/pt-br/conexoes/`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).toHaveAttribute("data-daily-done", "connections");
  const returning = await game.evaluate((element) => element.getBoundingClientRect().height);
  expect(returning).toBeGreaterThan(fresh + 100);

  await page.goto(`${baseURL}/pt-br/conexoes/arquivo/${listArchiveDates("connections")[0]}/`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).not.toHaveAttribute("data-daily-done");
});

async function giveUp(page: Page) {
  await page.getByTestId("game-board").getByRole("button", { name: "Desistir", exact: true }).click();
  await page.getByRole("button", { name: "Sim, desistir" }).click();
}

const DONE_TODAY = [
  { id: "grid", paths: { "pt-br": "/pt-br/grid/", en: "/en/grid/" }, serve: serveFixedGrid, finish: giveUp },
  { id: "map", paths: { "pt-br": "/pt-br/mapa/", en: "/en/map/" }, serve: serveFixedMap, finish: giveUp },
  {
    id: "code",
    paths: { "pt-br": "/pt-br/codigo/", en: "/en/code/" },
    serve: serveFixedCode,
    finish: async (page: Page) => {
      await chooseCode(page, fixedCodeGroups.secret);
      await page.getByRole("button", { name: "Enviar palpite" }).click();
    },
  },
] as const;

const DONE_TODAY_DESKTOP = [
  { id: "connections", paths: { "pt-br": "/pt-br/conexoes/", en: "/en/connections/" }, serve: serveFixedConnections, finish: giveUp },
  { id: "name-guess", paths: { "pt-br": "/pt-br/adivinhe/", en: "/en/guess/" }, serve: serveFixedNameGuess, finish: giveUp },
  {
    id: "crossword",
    paths: { "pt-br": "/pt-br/cruzadinha/", en: "/en/crossword/" },
    serve: (page: Page) => routeCrosswordDaily(page),
    finish: async (page: Page) => {
      await page.getByTestId("game-board").getByRole("button", { name: "Revelar respostas", exact: true }).click();
      await page.getByRole("button", { name: "Sim, revelar" }).click();
    },
  },
] as const;

type DoneGame = (typeof DONE_TODAY)[number] | (typeof DONE_TODAY_DESKTOP)[number];

async function returnWithTodayDone(page: Page, baseURL: string | undefined, game: DoneGame, locale: "pt-br" | "en") {
  await page.addInitScript((key) => localStorage.setItem(key, "rejected"), CONSENT_STORAGE_KEY);
  await game.serve(page);
  await page.goto(`${baseURL}${game.paths["pt-br"]}`);
  await game.finish(page);
  await expect(page.getByTestId("result-card")).toBeVisible();

  await observeLayoutShift(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/data/**", async (route) => {
    await held;
    await route.fallback();
  });
  await page.goto(`${baseURL}${game.paths[locale]}`, { waitUntil: "domcontentloaded" });
  await expect(page.locator("html")).toHaveAttribute("data-daily-done", game.id);
  await settleFrames(page);
  release();
  await expect(page.getByTestId("result-card")).toBeVisible();
  await settleFrames(page);
  expect(await readLayoutShift(page)).toBeLessThan(0.02);
}

for (const game of DONE_TODAY) {
  for (const locale of ["pt-br", "en"] as const) {
    test(`${game.id} (${locale}) reserva o resultado de quem volta com a partida de hoje feita`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await returnWithTodayDone(page, baseURL, game, locale);
    });
  }
}

for (const game of DONE_TODAY_DESKTOP) {
  test(`${game.id} a 1440px reserva o resultado de quem volta com a partida de hoje feita`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await returnWithTodayDone(page, baseURL, game, "pt-br");
  });
}
