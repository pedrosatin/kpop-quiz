import { act, renderHook } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dailyReferenceDate } from "../data/daily-artifact";
import { dailyGameStates } from "./daily-progress";
import {
  DAILY_STARTED_EVENT,
  DAILY_STARTED_STORAGE_KEY,
  markDailyGameStarted,
  startedDailyGames,
} from "./daily-started";
import { useGameAnalytics, type GameRoundContext } from "./game-analytics";
import { recordGameFinish } from "./player-stats";
import { throwOnLocalStorage } from "../test/throwing-storage";

function round(isDaily: boolean): GameRoundContext {
  return { game: "connections", locale: "pt-BR", isDaily: () => isDaily, outcome: null };
}

describe("daily started marker", () => {
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("keeps the games started on a day and forgets them the next day", () => {
    const listener = vi.fn<() => void>();
    window.addEventListener(DAILY_STARTED_EVENT, listener);
    markDailyGameStarted("grid", "2026-12-04");
    markDailyGameStarted("grid", "2026-12-04");
    markDailyGameStarted("map", "2026-12-04");
    window.removeEventListener(DAILY_STARTED_EVENT, listener);

    expect(startedDailyGames("2026-12-04")).toEqual(new Set(["grid", "map"]));
    expect(listener).toHaveBeenCalledTimes(2);
    expect(startedDailyGames("2026-12-05")).toEqual(new Set());
    markDailyGameStarted("quiz", "2026-12-05");
    expect(JSON.parse(localStorage.getItem(DAILY_STARTED_STORAGE_KEY)!)).toEqual({ date: "2026-12-05", games: ["quiz"] });
  });

  it("ignores a corrupt record and unknown games", () => {
    localStorage.setItem(DAILY_STARTED_STORAGE_KEY, "{");
    expect(startedDailyGames("2026-12-04")).toEqual(new Set());
    localStorage.setItem(DAILY_STARTED_STORAGE_KEY, JSON.stringify({ date: "2026-12-04", games: ["grid", "pong"] }));
    expect(startedDailyGames("2026-12-04")).toEqual(new Set(["grid"]));
  });

  it("survives storage that throws", () => {
    throwOnLocalStorage();
    expect(() => markDailyGameStarted("grid", "2026-12-04")).not.toThrow();
    expect(startedDailyGames("2026-12-04")).toEqual(new Set());
  });

  it("tells done, in progress, not played and left out of the day apart", () => {
    const today = "2026-12-04";
    recordGameFinish("connections", true, today);
    markDailyGameStarted("connections", today);
    markDailyGameStarted("grid", today);
    markDailyGameStarted("code", today);
    const states = dailyGameStates(today, new Set(["code"]));
    expect(states.connections).toBe("done");
    expect(states.grid).toBe("playing");
    expect(states.code).toBe("off");
    expect(states.quiz).toBe("todo");
  });

  it("is written by the first move of a daily round, not by free play", async () => {
    const today = dailyReferenceDate();
    const free = renderHook(() => useGameAnalytics(round(false), false));
    await act(() => free.result.current.start());
    expect(startedDailyGames(today)).toEqual(new Set());

    const daily = renderHook(() => useGameAnalytics(round(true), false));
    await act(() => daily.result.current.start());
    await act(() => daily.result.current.start());
    expect(startedDailyGames(today)).toEqual(new Set(["connections"]));
  });
});
