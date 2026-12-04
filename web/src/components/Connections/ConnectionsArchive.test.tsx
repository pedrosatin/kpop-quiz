import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import validPuzzleJson from "../../tests/fixtures/connections.daily.json";
import { getMessages } from "../../i18n/catalog";
import type { ConnectionsPuzzle } from "../../lib/quiz-types";
import {
  PLAYER_STATS_STORAGE_KEY,
  createInitialPlayerStats,
  isDailyMatchRecorded,
  loadPlayerStats,
  markGameMatchRecorded,
  savePlayerStats,
  type PlayerStats,
} from "../../lib/player-stats";
import { dailyChallengeNumber } from "../../lib/daily-challenge";
import { ConnectionsGame, SUBMIT_GUARD_MS } from "./ConnectionsGame";
import { generateShareText } from "./ConnectionsResults";
import { renderToString } from "preact-render-to-string";
import { ArchiveList } from "../Archive/ArchiveList";
import { onDay, resetStaleDaily, serveDailyBoard, trackDailyParam } from "../../test/stale-daily";

const puzzle = validPuzzleJson as unknown as ConnectionsPuzzle;
const pt = getMessages("pt-BR");
const day = puzzle.reference_date;
const today = "2026-09-21";

let clock = 1000;

function labelOf(id: string): string {
  const item = puzzle.items.find((i) => i.id === id)!;
  return item.labels["pt-BR"] || item.canonical_name;
}

function guess(ids: string[]): void {
  ids.forEach((id) => fireEvent.click(screen.getByRole("button", { name: labelOf(id) })));
  clock += SUBMIT_GUARD_MS + 1;
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
}

function seededStats(): PlayerStats {
  const stats = createInitialPlayerStats();
  stats.overall = { played: 12, won: 10, currentStreak: 5, maxStreak: 7, lastPlayedDate: "2026-09-20", graceDayUsed: true };
  stats.games.connections = { played: 8, won: 6, currentStreak: 3, maxStreak: 4, lastPlayedDate: "2026-09-19" };
  stats.dailySetsCompleted = 2;
  stats.lastDailySetDate = "2026-09-19";
  stats.dailySetLines = { "2026-09-20": { quiz: "K-pop Quiz #3 · Quiz" } };
  return stats;
}

async function playArchive(win = true) {
  render(<ConnectionsGame locale="pt-BR" messages={pt} archiveDate={day} />);
  await screen.findByRole("button", { name: "Enviar" });
  if (win) {
    for (const category of puzzle.categories) guess(category.item_ids);
  } else {
    fireEvent.click(screen.getByRole("button", { name: pt.giveUp }));
    fireEvent.click(await screen.findByRole("button", { name: pt.giveUpConfirmAction }));
  }
  await screen.findByTestId("game-result");
}

describe("Connections archive day", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(performance, "now").mockImplementation(() => clock);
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
    await playArchive();
    const urls = vi.mocked(fetch).mock.calls.map((call) => String(call[0]));
    expect(urls).toEqual([`/data/connections.${day}.json`]);
    expect(screen.queryByTestId("stale-daily-notice")).toBeNull();
    expect(screen.queryByTestId("daily-done")).toBeNull();
  });

  it.each([true, false])("counts as free play and leaves streaks, grace day and the daily set alone (win: %s)", async (win) => {
    const before = seededStats();
    const daily = trackDailyParam();
    await playArchive(win);

    const after = loadPlayerStats();
    expect(after.overall).toEqual({ ...before.overall, played: 13, won: before.overall.won + (win ? 1 : 0) });
    expect(after.games.connections).toEqual({
      ...before.games.connections,
      played: 9,
      won: before.games.connections.won + (win ? 1 : 0),
    });
    expect(after.dailySetsCompleted).toBe(before.dailySetsCompleted);
    expect(after.lastDailySetDate).toBe(before.lastDailySetDate);
    expect(after.dailySetLines).toEqual(before.dailySetLines);
    expect(isDailyMatchRecorded("connections", day)).toBe(false);
    expect(isDailyMatchRecorded("connections", today)).toBe(false);
    expect(screen.queryByTestId("daily-next")).toBeNull();
    expect(screen.getByTestId("archive-next")).toBeInTheDocument();
    await vi.waitFor(() => expect(daily().length).toBeGreaterThan(0));
    expect(new Set(daily())).toEqual(new Set(["no"]));
  });

  it("counts the same archived day once, even after a reload", async () => {
    await playArchive();
    cleanup();
    render(<ConnectionsGame locale="pt-BR" messages={pt} archiveDate={day} />);
    await screen.findByTestId("game-result");
    expect(loadPlayerStats().games.connections.played).toBe(9);
  });

  it("counts nothing when the day was already counted as the daily challenge", async () => {
    markGameMatchRecorded("connections", `daily-${day}`);
    const stored = localStorage.getItem(PLAYER_STATS_STORAGE_KEY);
    await playArchive();
    expect(localStorage.getItem(PLAYER_STATS_STORAGE_KEY)).toBe(stored);
    expect(screen.queryByTestId("daily-done")).toBeNull();
  });

  it("shares that day's #N and links to that day's page", async () => {
    const text = generateShareText({
      puzzle, guessHistory: puzzle.categories.map((c) => c.item_ids), mistakesRemaining: 4, locale: "pt-BR", monochrome: false, archive: true,
    });
    const number = dailyChallengeNumber("connections", day);
    expect(text.split("\n")[0]).toBe(`K-pop Quiz #${number} · Conexões`);
    expect(text).toContain(`https://kpopquiz.online/pt-br/conexoes/arquivo/${day}/?s=connections`);
    expect(text).not.toContain("https://kpopquiz.online/pt-br/conexoes/?");
    const en = generateShareText({
      puzzle, guessHistory: [], mistakesRemaining: 4, locale: "en", monochrome: false, archive: true,
    });
    expect(en.split("\n")[0]).toBe(`K-pop Quiz #${number} · Connections`);
    expect(en).toContain(`https://kpopquiz.online/en/connections/archive/${day}/?s=connections`);
  });

  it("sends today's board back to the game page instead of playing it from the archive", async () => {
    onDay(day);
    render(<ConnectionsGame locale="pt-BR" messages={pt} archiveDate={day} />);
    const notice = await screen.findByTestId("archive-today");
    expect(notice).toHaveTextContent(pt.gameArchive.todayNotice(pt.gameConnections));
    expect(screen.getByRole("link", { name: pt.gameArchive.playToday })).toHaveAttribute("href", "/pt-br/conexoes/");
    expect(screen.getByRole("link", { name: pt.gameArchive.otherDays })).toHaveAttribute("href", "/pt-br/conexoes/arquivo/");
    expect(fetch).not.toHaveBeenCalled();
  });

  it("links the end of the daily game to the archive", async () => {
    onDay(day);
    render(<ConnectionsGame locale="pt-BR" messages={pt} />);
    await screen.findByRole("button", { name: "Enviar" });
    for (const category of puzzle.categories) guess(category.item_ids);
    await screen.findByTestId("game-result");
    expect(screen.getByRole("link", { name: pt.gameArchive.link })).toHaveAttribute("href", "/pt-br/conexoes/arquivo/");
    expect(screen.getByTestId("daily-next")).toBeInTheDocument();
    expect(isDailyMatchRecorded("connections", day)).toBe(true);
  });
});

describe("Connections archive list", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("lists past days newest first and drops today and later", async () => {
    onDay("2026-11-29");
    render(<ArchiveList game="connections" dates={["2026-11-30", "2026-11-29", "2026-11-28", "2026-11-20"]} locale="pt-BR" />);
    await vi.waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(2));
    const links = screen.getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "/pt-br/conexoes/arquivo/2026-11-28/",
      "/pt-br/conexoes/arquivo/2026-11-20/",
    ]);
    expect(links[0]).toHaveTextContent(`#${dailyChallengeNumber("connections", "2026-11-28")} · 28 de nov. de 2026`);
  });

  it("renders on the server without the build's own day, so hydration keeps the list in place", () => {
    const html = renderToString(
      <ArchiveList game="connections" dates={["2026-11-29", "2026-11-28", "2026-11-20"]} locale="pt-BR" builtOn="2026-11-29" />,
    );
    expect(html).not.toContain("/pt-br/conexoes/arquivo/2026-11-29/");
    expect(html).toContain("/pt-br/conexoes/arquivo/2026-11-28/");
    expect(html).toContain("/pt-br/conexoes/arquivo/2026-11-20/");
  });

  it("says so when no past day is published yet", async () => {
    onDay("2026-11-29");
    render(<ArchiveList game="connections" dates={["2026-11-29"]} locale="en" />);
    expect(await screen.findByTestId("archive-empty")).toHaveTextContent(getMessages("en").gameArchive.empty);
  });
});
