import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures/consent";
import { ALL_GAME_IDS, PLAYER_STATS_STORAGE_KEY, type GameStats, type PlayerStats } from "../src/lib/player-stats";

const many = (extra: Partial<GameStats> = {}): GameStats => ({
  played: 1234,
  won: 1234,
  currentStreak: 1234,
  maxStreak: 1234,
  graceDayUsed: true,
  lastPlayedDate: "2026-09-17",
  ...extra,
});

const worstCase: PlayerStats = {
  version: 1,
  overall: { ...many(), played: 12345, won: 12345 },
  games: {
    ...(Object.fromEntries(ALL_GAME_IDS.map((id) => [id, many()])) as PlayerStats["games"]),
    "name-guess": many({ guessDistribution: { 1: 1234, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 } }),
  },
  dailySetsCompleted: 1234,
  lastDailySetDate: "2026-09-17",
};

async function openStats(page: Page, path: string): Promise<void> {
  await page.addInitScript(([key, stats]) => window.localStorage.setItem(key, stats), [PLAYER_STATS_STORAGE_KEY, JSON.stringify(worstCase)] as const);
  await page.goto(path);
  const island = page.locator('astro-island[component-url*="StatsNavTrigger"]');
  await expect(island).not.toHaveAttribute("ssr");
  await page.locator("#stats-open-nav-btn").click();
  await expect(page.locator(".stats-modal-card")).toBeVisible();
}

function layout(page: Page) {
  return page.locator(".stats-modal-card").evaluate((card) => {
    const stats = [...card.querySelectorAll<HTMLElement>(".result-stat")];
    const rows = new Map<number, number[]>();
    for (const stat of stats) {
      const top = Math.round(stat.getBoundingClientRect().top);
      const value = stat.querySelector(".result-stat-value")!.getBoundingClientRect().top;
      rows.set(top, [...(rows.get(top) ?? []), Math.round(value)]);
    }
    return {
      cardOverflow: card.scrollWidth - card.clientWidth,
      statOverflow: Math.max(0, ...stats.map((stat) => stat.scrollWidth - stat.clientWidth)),
      values: stats.map((stat) => stat.querySelector(".result-stat-value")!.textContent),
      misalignedRows: [...rows.values()].filter((tops) => new Set(tops).size > 1).length,
      labelAlign: [...new Set(stats.map((stat) => getComputedStyle(stat.querySelector(".result-stat-label")!).textAlign))],
      barCounts: [...card.querySelectorAll(".stats-bar-count")].map((count) => count.textContent),
    };
  });
}

for (const width of [320, 390]) {
  for (const { locale, path, thousands, huge } of [
    { locale: "pt-BR", path: "/pt-br/codigo/", thousands: "1.234", huge: "12.345" },
    { locale: "en", path: "/en/code/", thousands: "1,234", huge: "12,345" },
  ]) {
    test(`stats worst case fits ${width}px in ${locale}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await openStats(page, path);

      await page.locator("#stats-tab-overall").click();
      const overall = await layout(page);
      expect(overall).toMatchObject({ cardOverflow: 0, statOverflow: 0, misalignedRows: 0, labelAlign: ["center"] });
      expect(overall.values).toEqual([huge, "100%", thousands, thousands, thousands]);

      await page.locator("#stats-tab-name-guess").click();
      const nameGuess = await layout(page);
      expect(nameGuess).toMatchObject({ cardOverflow: 0, statOverflow: 0, misalignedRows: 0 });
      expect(nameGuess.barCounts).toEqual([thousands, "0", "0", "0", "0", "0", "0"]);
    });
  }
}
