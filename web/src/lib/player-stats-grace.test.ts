import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dailyReferenceDate } from "../data/daily-artifact";
import {
  ALL_GAME_IDS, PLAYER_STATS_STORAGE_KEY, applyPlayerStatsFile, createInitialPlayerStats,
  exportPlayerStatsJson, loadPlayerStats,
  parsePlayerStatsJson, recordGameFinish, savePlayerStats,
} from "./player-stats";

describe("one grace day per streak", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

  it("crossword streak survives an omitted day via the forgiven gap", () => {
    recordGameFinish("crossword", true, "2026-09-01");
    const stats = recordGameFinish("crossword", true, "2026-09-03");
    expect(stats.games.crossword.currentStreak).toBe(2);
    expect(stats.games.crossword.graceDayUsed).toBe(true);
    expect(stats.games.crossword.lastPlayedDate).toBe("2026-09-03");
  });

  it("forgives one missing day, preserves use on the same and next day, and restores it after a second gap", () => {
    recordGameFinish("quiz", true, "2026-09-01");
    for (const date of ["2026-09-03", "2026-09-03", "2026-09-04"]) {
      const stats = recordGameFinish("quiz", true, date);
      for (const block of [stats.overall, stats.games.quiz]) {
        expect(block.currentStreak).toBe(date.endsWith("04") ? 3 : 2);
        expect(block.graceDayUsed).toBe(true);
      }
    }
    let stats = recordGameFinish("quiz", true, "2026-09-06");
    for (const block of [stats.overall, stats.games.quiz]) {
      expect(block.currentStreak).toBe(1);
      expect(block.maxStreak).toBe(3);
      expect(block.graceDayUsed ?? false).toBe(false);
    }
    stats = recordGameFinish("quiz", true, "2026-09-08");
    expect(stats.overall.currentStreak).toBe(2);
    expect(stats.games.quiz.graceDayUsed).toBe(true);
  });

  it.each([false, true])("restarts after two missing days with used=%s", (used) => {
    recordGameFinish("quiz", true, "2026-09-01");
    if (used) recordGameFinish("quiz", true, "2026-09-03");
    const stats = recordGameFinish("quiz", true, used ? "2026-09-06" : "2026-09-04");
    for (const block of [stats.overall, stats.games.quiz]) {
      expect(block.currentStreak).toBe(1);
      expect(block.graceDayUsed ?? false).toBe(false);
    }
  });

  it.each([false, true])("a loss resets the game even with used=%s", (used) => {
    recordGameFinish("quiz", true, "2026-09-01");
    if (used) recordGameFinish("quiz", true, "2026-09-03");
    let stats = recordGameFinish("quiz", false, used ? "2026-09-04" : "2026-09-03");
    expect(stats.games.quiz.currentStreak).toBe(0);
    expect(stats.overall.currentStreak).toBe(used ? 3 : 2);
    stats = recordGameFinish("quiz", true, "2026-09-05");
    expect(stats.games.quiz.currentStreak).toBe(1);
    expect(stats.games.quiz.graceDayUsed ?? false).toBe(false);
    stats = recordGameFinish("quiz", true, "2026-09-07");
    expect(stats.games.quiz.currentStreak).toBe(2);
    expect(stats.games.quiz.graceDayUsed).toBe(true);
  });

  it("keeps grace days independent across games and overall participation", () => {
    recordGameFinish("quiz", true, "2026-09-01");
    recordGameFinish("grid", true, "2026-09-02");
    const stats = recordGameFinish("quiz", true, "2026-09-03");
    expect(stats.overall.currentStreak).toBe(3);
    expect(stats.overall.graceDayUsed ?? false).toBe(false);
    expect(stats.games.quiz.graceDayUsed).toBe(true);
    expect(stats.games.grid.graceDayUsed ?? false).toBe(false);
  });

  it.each([false, true])("free play does not consume or restore grace with used=%s", (used) => {
    recordGameFinish("quiz", true, "2026-09-01");
    if (used) recordGameFinish("quiz", true, "2026-09-03");
    const before = loadPlayerStats();
    const stats = recordGameFinish("quiz", false);
    for (const [prev, next] of [[before.overall, stats.overall], [before.games.quiz, stats.games.quiz]]) {
      expect(next).toMatchObject({ currentStreak: prev!.currentStreak, lastPlayedDate: prev!.lastPlayedDate });
      expect(next!.graceDayUsed).toBe(prev!.graceDayUsed);
    }
  });

  it("an older archive date does not consume or restore grace", () => {
    recordGameFinish("quiz", true, "2026-09-01");
    recordGameFinish("quiz", true, "2026-09-03");
    const stats = recordGameFinish("quiz", false, "2026-09-02");
    for (const block of [stats.overall, stats.games.quiz]) {
      expect(block.currentStreak).toBe(2);
      expect(block.graceDayUsed).toBe(true);
      expect(block.lastPlayedDate).toBe("2026-09-03");
    }
  });

  it("uses midnight in São Paulo on a device in Tokyo", () => {
    vi.stubEnv("TZ", "Asia/Tokyo");
    recordGameFinish("quiz", true, "2026-09-01");
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-03T02:59:59Z"));
    expect(dailyReferenceDate()).toBe("2026-09-02");
    vi.setSystemTime(new Date("2026-09-03T03:00:00Z"));
    expect(dailyReferenceDate()).toBe("2026-09-03");
    const stats = recordGameFinish("quiz", true, dailyReferenceDate());
    expect(stats.overall.currentStreak).toBe(2);
    expect(stats.games.quiz.graceDayUsed).toBe(true);
  });

  it("loads and imports legacy data with grace available", () => {
    const legacy = createInitialPlayerStats();
    savePlayerStats(legacy);
    expect(loadPlayerStats().overall.graceDayUsed ?? false).toBe(false);
    const parsed = parsePlayerStatsJson(JSON.stringify(legacy));
    if (!parsed.success) throw new Error("fixture must parse");
    expect(applyPlayerStatsFile(parsed.file).success).toBe(true);
    recordGameFinish("quiz", true, "2026-09-01");
    expect(recordGameFinish("quiz", true, "2026-09-03").games.quiz.graceDayUsed).toBe(true);
  });

  it("exports and imports grace use for every game and the overall streak", () => {
    for (const id of ALL_GAME_IDS) {
      recordGameFinish(id, true, "2026-09-01");
    }
    for (const id of ALL_GAME_IDS) {
      recordGameFinish(id, true, "2026-09-03");
    }
    const before = loadPlayerStats();
    const json = exportPlayerStatsJson();
    localStorage.removeItem(PLAYER_STATS_STORAGE_KEY);
    const parsed = parsePlayerStatsJson(json);
    if (!parsed.success) throw new Error("fixture must parse");
    expect(applyPlayerStatsFile(parsed.file).success).toBe(true);
    expect(loadPlayerStats()).toEqual(before);
    expect(before.overall.graceDayUsed).toBe(true);
    for (const id of ALL_GAME_IDS) expect(before.games[id].graceDayUsed).toBe(true);
  });

  it.each(["overall", "quiz"])("rejects an invalid grace value in %s without writing", (key) => {
    const payload = JSON.parse(JSON.stringify(createInitialPlayerStats()));
    (key === "overall" ? payload.overall : payload.games.quiz).graceDayUsed = "true";
    expect(parsePlayerStatsJson(JSON.stringify(payload)).success).toBe(false);
    expect(localStorage.getItem(PLAYER_STATS_STORAGE_KEY)).toBeNull();
  });
});
