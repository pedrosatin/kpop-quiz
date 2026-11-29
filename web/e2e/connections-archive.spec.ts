import { readdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures/consent";
import { joinBaseUrl } from "../src/lib/join-base-url";
import {
  CONNECTIONS_ARCHIVE_PATHS,
  connectionsArchiveDates,
  connectionsArchiveDayPath,
} from "../src/lib/connections-archive";
import { dailyChallengeNumber } from "../src/lib/daily-challenge";
import { PLAYER_STATS_STORAGE_KEY, createInitialPlayerStats } from "../src/lib/player-stats";
import { RESULT_GUARD_MS } from "../src/components/Results/use-result-action-guard";
import { SUBMIT_GUARD_MS } from "../src/components/Connections/ConnectionsGameContent";
import { fixedConnections } from "./helpers/fixed-daily";
import { crossGuard, installGuardClock } from "./helpers/guard-clock";
import { visibleLabels } from "./helpers/visible-names";

const DATES = connectionsArchiveDates(readdirSync(new URL("../public/data/", import.meta.url)));
const LATEST = DATES[0]!;
const PROD = "https://kpopquiz.online";

function dayAfter(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

function seededStats() {
  const stats = createInitialPlayerStats();
  stats.overall = { played: 12, won: 10, currentStreak: 5, maxStreak: 7, lastPlayedDate: LATEST, graceDayUsed: true };
  stats.games.connections = { played: 8, won: 6, currentStreak: 3, maxStreak: 4, lastPlayedDate: LATEST };
  stats.dailySetsCompleted = 2;
  stats.lastDailySetDate = LATEST;
  return stats;
}

async function expectHead(page: Page, path: string, indexable: boolean): Promise<void> {
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${PROD}${path}`);
  await expect(page.locator('meta[name="robots"][content="noindex"]')).toHaveCount(indexable ? 0 : 1);
}

test.describe("Connections archive", () => {
  test.skip(DATES.length === 0, "the build publishes no dated Connections board yet");

  test("the game page links to an indexable archive that lists past days newest first, in pt and en", async ({ page, baseURL }) => {
    await installGuardClock(page, new Date(`${dayAfter(LATEST)}T18:00:00Z`));
    await page.goto(joinBaseUrl(baseURL!, "/pt-br/conexoes/"));
    await page.getByRole("link", { name: "Jogar dias anteriores" }).click();
    await expect(page).toHaveURL(new RegExp(`${CONNECTIONS_ARCHIVE_PATHS["pt-BR"]}$`));

    for (const locale of ["pt-BR", "en"] as const) {
      const path = CONNECTIONS_ARCHIVE_PATHS[locale];
      await page.goto(joinBaseUrl(baseURL!, path));
      await expectHead(page, path, true);
      await expect(page.getByRole("heading", { level: 1 })).toContainText(locale === "pt-BR" ? "Arquivo" : "archive");
      const links = page.getByTestId("archive-list").getByRole("link");
      await expect(links).toHaveCount(DATES.length);
      const hrefs = await links.evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
      expect(hrefs.map((href) => href!.replace(/^.*?(\/(?:pt-br|en)\/)/, "$1"))).toEqual(
        DATES.map((date) => connectionsArchiveDayPath(date, locale)),
      );
      await expect(links.first()).toContainText(`#${dailyChallengeNumber("connections", LATEST)}`);
    }
  });

  test("an archived day opens noindex, plays its dated board as free play and shares that day's #N", async ({ page, baseURL }) => {
    const board = { ...fixedConnections, reference_date: LATEST };
    const fetched: string[] = [];
    await page.route(`**/data/connections.${LATEST}.json*`, (route) => {
      fetched.push(route.request().url());
      return route.fulfill({ json: board });
    });
    await installGuardClock(page, new Date(`${dayAfter(LATEST)}T18:00:00Z`));
    await page.addInitScript(([key, stats]) => {
      if (!window.localStorage.getItem(key)) window.localStorage.setItem(key, stats);
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    }, [PLAYER_STATS_STORAGE_KEY, JSON.stringify(seededStats())] as const);

    const path = connectionsArchiveDayPath(LATEST, "pt-BR");
    await page.goto(joinBaseUrl(baseURL!, path));
    await expectHead(page, path, false);
    const gameBoard = page.getByTestId("game-board");
    await expect(gameBoard).toBeVisible();
    expect(fetched).toHaveLength(1);
    await expect(page.getByTestId("stale-daily-notice")).toHaveCount(0);

    const labels = visibleLabels(board.items, "pt-BR");
    for (const category of board.categories) {
      for (const id of category.item_ids) {
        await gameBoard.getByRole("button", { name: labels.get(id)!, exact: true }).click();
      }
      await crossGuard(page, SUBMIT_GUARD_MS + 50);
      await gameBoard.getByRole("button", { name: "Enviar" }).click();
    }
    await expect(page.getByTestId("game-result")).toBeVisible();
    await expect(page.getByTestId("archive-next")).toBeVisible();
    await expect(page.getByTestId("daily-next")).toHaveCount(0);

    const stored = await page.evaluate(() => ({ ...window.localStorage }));
    const stats = JSON.parse(stored[PLAYER_STATS_STORAGE_KEY]!);
    const before = seededStats();
    expect(stats.overall).toEqual({ ...before.overall, played: 13, won: 11 });
    expect(stats.games.connections).toMatchObject({ ...before.games.connections, played: 9, won: 7 });
    expect(stats.games.connections.graceDayUsed).toBeUndefined();
    expect(stats.dailySetsCompleted).toBe(2);
    expect(stats.lastDailySetDate).toBe(LATEST);
    expect(stats.dailySetLines ?? {}).toEqual({});
    expect(Object.keys(stored).filter((key) => key.startsWith("kpop-match-recorded-connections-"))).toEqual([
      `kpop-match-recorded-connections-archive-${LATEST}`,
    ]);

    await crossGuard(page, RESULT_GUARD_MS + 100);
    await page.getByRole("button", { name: "Compartilhar resultado" }).click();
    const text = await page.getByRole("textbox").inputValue();
    expect(text.split("\n")[0]).toBe(`K-pop Quiz #${dailyChallengeNumber("connections", LATEST)} · Conexões`);
    expect(text).toContain(`${PROD}${path}?s=connections`);
  });

  test("the English day page is noindex with its own canonical", async ({ page, baseURL }) => {
    await page.route(`**/data/connections.${LATEST}.json*`, (route) =>
      route.fulfill({ json: { ...fixedConnections, reference_date: LATEST } }));
    await installGuardClock(page, new Date(`${dayAfter(LATEST)}T18:00:00Z`));
    const path = connectionsArchiveDayPath(LATEST, "en");
    await page.goto(joinBaseUrl(baseURL!, path));
    await expectHead(page, path, false);
    await expect(page.getByTestId("game-board")).toBeVisible();
    await expect(page.getByRole("button", { name: "Submit" })).toBeVisible();
  });

  test("a day that is still today sends the player to the game page", async ({ page, baseURL }) => {
    await installGuardClock(page, new Date(`${LATEST}T18:00:00Z`));
    await page.goto(joinBaseUrl(baseURL!, connectionsArchiveDayPath(LATEST, "pt-BR")));
    await expect(page.getByTestId("archive-today")).toBeVisible();
    await expect(page.getByRole("link", { name: "Jogar o desafio de hoje" }).first()).toHaveAttribute(
      "href",
      /\/pt-br\/conexoes\/$/,
    );
    await expect(page.getByTestId("game-board")).toHaveCount(0);
  });
});
