import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import validPuzzleJson from "../../tests/fixtures/name-guess.daily.json";
import { getMessages } from "../../i18n/catalog";
import type { NameGuessPuzzle } from "../../lib/quiz-types";
import {
  createInitialPlayerStats,
  isDailyMatchRecorded,
  loadPlayerStats,
  savePlayerStats,
  type PlayerStats,
} from "../../lib/player-stats";
import { NameGuessGame } from "./NameGuessGame";
import { onDay, resetStaleDaily, serveDailyBoard, trackDailyParam } from "../../test/stale-daily";

const puzzle = validPuzzleJson as unknown as NameGuessPuzzle;
const pt = getMessages("pt-BR");
const day = puzzle.reference_date;
const today = "2026-09-21";

function seededStats(): PlayerStats {
  const stats = createInitialPlayerStats();
  stats.overall = { played: 12, won: 10, currentStreak: 5, maxStreak: 7, lastPlayedDate: "2026-09-20", graceDayUsed: true };
  stats.games["name-guess"] = { played: 8, won: 6, currentStreak: 3, maxStreak: 4, lastPlayedDate: "2026-09-19" };
  stats.dailySetsCompleted = 2;
  stats.lastDailySetDate = "2026-09-19";
  stats.dailySetLines = { "2026-09-20": { quiz: "K-pop Quiz #3 · Quiz" } };
  return stats;
}

async function playArchiveGiveUp() {
  render(<NameGuessGame locale="pt-BR" archiveDate={day} />);
  await screen.findByRole("button", { name: pt.giveUp });
  fireEvent.click(screen.getByRole("button", { name: pt.giveUp }));
  fireEvent.click(await screen.findByRole("button", { name: pt.giveUpConfirmAction }));
  await screen.findByTestId("game-result");
}

describe("NameGuess archive day", () => {
  beforeEach(() => {
    localStorage.clear();
    serveDailyBoard(puzzle);
    onDay(today);
    savePlayerStats(seededStats());
  });

  afterEach(() => {
    cleanup();
    resetStaleDaily();
    vi.restoreAllMocks();
  });

  it("loads the dated board of that day and shows no stale notice", async () => {
    await playArchiveGiveUp();
    const urls = vi.mocked(fetch).mock.calls.map((call) => String(call[0]));
    expect(urls).toEqual([`/data/name-guess.${day}.json`]);
    expect(screen.queryByTestId("stale-daily-notice")).toBeNull();
    expect(screen.queryByTestId("daily-done")).toBeNull();
  });

  it("counts as free play and leaves streaks, grace day and the daily set alone", async () => {
    const before = seededStats();
    const daily = trackDailyParam();
    await playArchiveGiveUp();

    const after = loadPlayerStats();
    expect(after.overall).toEqual({ ...before.overall, played: 13, won: before.overall.won });
    expect(after.games["name-guess"]).toMatchObject({
      currentStreak: before.games["name-guess"]!.currentStreak,
      maxStreak: before.games["name-guess"]!.maxStreak,
      lastPlayedDate: before.games["name-guess"]!.lastPlayedDate,
      played: 9,
      won: before.games["name-guess"]!.won,
    });
    expect(after.dailySetsCompleted).toBe(before.dailySetsCompleted);
    expect(after.lastDailySetDate).toBe(before.lastDailySetDate);
    expect(after.dailySetLines).toEqual(before.dailySetLines);
    expect(isDailyMatchRecorded("name-guess", day)).toBe(false);
    expect(isDailyMatchRecorded("name-guess", today)).toBe(false);
    expect(screen.queryByTestId("daily-next")).toBeNull();
    expect(screen.getByTestId("archive-next")).toBeInTheDocument();
    await vi.waitFor(() => expect(daily().length).toBeGreaterThan(0));
    expect(new Set(daily())).toEqual(new Set(["no"]));
  });

  it("redirects when the day is still today in Sao Paulo", () => {
    onDay(day);
    render(<NameGuessGame locale="pt-BR" archiveDate={day} />);
    expect(screen.getByTestId("archive-today")).toHaveTextContent(pt.gameArchive.todayNotice(pt.gameNameGuess));
    expect(screen.getByRole("link", { name: pt.gameArchive.playToday })).toHaveAttribute("href", "/pt-br/adivinhe/");
  });
});
