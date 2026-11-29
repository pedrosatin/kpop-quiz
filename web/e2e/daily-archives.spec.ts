import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { test, expect } from "./fixtures/consent";
import { joinBaseUrl } from "../src/lib/join-base-url";
import { ARCHIVE_GAME_META, ARCHIVE_GAMES, ARCHIVE_PATHS, archiveDayPath, type ArchiveGame } from "../src/lib/daily-archive";
import { dailyChallengeNumber } from "../src/lib/daily-challenge";
import { PLAYER_STATS_STORAGE_KEY, createInitialPlayerStats } from "../src/lib/player-stats";
import { installGuardClock } from "./helpers/guard-clock";

const DATA_DIR = fileURLToPath(new URL("../public/data/", import.meta.url));
const PROD = "https://kpopquiz.online";

const GAME_PATHS: Record<ArchiveGame, { playPt: string; confirm?: boolean }> = {
  grid: { playPt: "/pt-br/grid/", confirm: true },
  connections: { playPt: "/pt-br/conexoes/", confirm: true },
  nameGuess: { playPt: "/pt-br/adivinhe/", confirm: true },
  wordSearch: { playPt: "/pt-br/caca-palavras/", confirm: true },
  timeline: { playPt: "/pt-br/linha-do-tempo/", confirm: true },
  code: { playPt: "/pt-br/codigo/" },
  crossword: { playPt: "/pt-br/cruzadinha/", confirm: true },
  strands: { playPt: "/pt-br/palavras-conectadas/", confirm: true },
};

function datedBoards(game: ArchiveGame): string[] {
  const prefix = ARCHIVE_GAME_META[game].prefix;
  const pattern = new RegExp(`^${prefix}\\.(\\d{4}-\\d{2}-\\d{2})\\.json$`);
  return readdirSync(DATA_DIR)
    .map((name) => pattern.exec(name)?.[1])
    .filter((date): date is string => Boolean(date))
    .sort()
    .reverse();
}

function dayAfter(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

function seededStats(game: ArchiveGame, day: string) {
  const stats = createInitialPlayerStats();
  const gameId = ARCHIVE_GAME_META[game].gameId;
  stats.overall = { played: 12, won: 10, currentStreak: 5, maxStreak: 7, lastPlayedDate: day, graceDayUsed: true };
  stats.games[gameId] = { played: 8, won: 6, currentStreak: 3, maxStreak: 4, lastPlayedDate: day };
  stats.dailySetsCompleted = 2;
  stats.lastDailySetDate = day;
  return stats;
}

async function expectHead(page: Page, path: string, indexable: boolean): Promise<void> {
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${PROD}${path}`);
  await expect(page.locator('meta[name="robots"][content="noindex"]')).toHaveCount(indexable ? 0 : 1);
}

async function finishArchiveRound(
  page: Page,
  game: ArchiveGame,
  boardJson: { secret?: string[] },
): Promise<void> {
  const board = page.getByTestId("game-board");
  await expect(board).toBeVisible();

  if (game === "code") {
    const secret = boardJson.secret;
    if (!secret || secret.length !== 4) {
      throw new Error("code archive board is missing a 4-symbol secret");
    }
    const selects = board.locator("select");
    for (let i = 0; i < 4; i++) {
      await selects.nth(i).selectOption(secret[i]!);
    }
    await board.getByRole("button", { name: /Enviar|Submit/ }).click();
  } else if (game === "crossword") {
    await board.getByRole("button", { name: "Revelar respostas" }).click();
    await page.getByRole("button", { name: /Sim, revelar|Yes, reveal/ }).click();
  } else {
    await board.getByRole("button", { name: "Desistir" }).click();
    if (GAME_PATHS[game].confirm) {
      await page.getByRole("button", { name: "Sim, desistir" }).click();
    }
  }
  await expect(page.getByTestId("game-result")).toBeVisible({ timeout: 15_000 });
}

for (const game of ARCHIVE_GAMES) {
  const dates = datedBoards(game);
  const latest = dates[0];

  test.describe(`${game} archive`, () => {
    test.skip(!latest, `no dated ${ARCHIVE_GAME_META[game].prefix}.<date>.json yet`);

    test("lists past days from an indexable archive and plays one as free play", async ({ page, baseURL }) => {
      const day = latest!;
      const boardJson = JSON.parse(
        readFileSync(join(DATA_DIR, `${ARCHIVE_GAME_META[game].prefix}.${day}.json`), "utf8"),
      );
      await page.route(`**/data/${ARCHIVE_GAME_META[game].prefix}.${day}.json*`, (route) =>
        route.fulfill({ json: { ...boardJson, reference_date: day } }),
      );
      await installGuardClock(page, new Date(`${dayAfter(day)}T18:00:00Z`));
      await page.addInitScript(([key, stats]) => {
        window.localStorage.clear();
        window.localStorage.setItem(key, stats);
      }, [PLAYER_STATS_STORAGE_KEY, JSON.stringify(seededStats(game, day))] as const);

      await page.goto(joinBaseUrl(baseURL!, GAME_PATHS[game].playPt));
      await page.getByRole("link", { name: "Jogar dias anteriores" }).click();
      await expect(page).toHaveURL(new RegExp(`${ARCHIVE_PATHS[game]["pt-BR"]}$`));
      await expectHead(page, ARCHIVE_PATHS[game]["pt-BR"], true);
      await expect(page.getByTestId("archive-list").getByRole("link").first()).toContainText(
        `#${dailyChallengeNumber(game, day)}`,
      );

      const path = archiveDayPath(game, day, "pt-BR");
      await page.goto(joinBaseUrl(baseURL!, path));
      await expectHead(page, path, false);
      await expect(page.getByTestId("stale-daily-notice")).toHaveCount(0);

      await finishArchiveRound(page, game, boardJson);
      await expect(page.getByTestId("archive-next")).toBeVisible();
      await expect(page.getByTestId("daily-next")).toHaveCount(0);

      const stats = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key)!), PLAYER_STATS_STORAGE_KEY);
      const before = seededStats(game, day);
      const gameId = ARCHIVE_GAME_META[game].gameId;
      expect(stats.overall.currentStreak).toBe(before.overall.currentStreak);
      expect(stats.overall.lastPlayedDate).toBe(before.overall.lastPlayedDate);
      expect(stats.overall.graceDayUsed).toBe(true);
      expect(stats.games[gameId].currentStreak).toBe(before.games[gameId]!.currentStreak);
      expect(stats.games[gameId].lastPlayedDate).toBe(before.games[gameId]!.lastPlayedDate);
      expect(stats.dailySetsCompleted).toBe(2);
      expect(stats.lastDailySetDate).toBe(day);
      expect(stats.overall.played).toBe(before.overall.played + 1);
    });
  });
}
