import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildDailySetShareText,
  dailySetLine,
  isDailySetComplete,
  recordDailySetComplete,
  rememberDailySetLine,
  stripShareUrl,
} from "./daily-set";
import { DAILY_GAMES, statsGameId } from "./daily-progress";
import { dailyReferenceDate } from "../data/daily-artifact";
import { getMessages, type SeoRouteKey } from "../i18n/catalog";
import { seoShareUrl } from "./seo-routes";
import {
  ALL_GAME_IDS,
  applyPlayerStatsFile,
  createInitialPlayerStats,
  exportPlayerStatsJson,
  loadPlayerStats,
  parsePlayerStatsJson,
  PLAYER_STATS_STORAGE_KEY,
  recordGameFinish,
  resetPlayerStats,
  savePlayerStats,
} from "./player-stats";
import { mapPilotStorageKey } from "../components/MapPilot/map-pilot-save";

const TODAY = "2026-11-10";

function finishAllDaily(date: string): void {
  for (const id of ALL_GAME_IDS) recordGameFinish(id, true, date);
  localStorage.setItem(
    mapPilotStorageKey(date),
    JSON.stringify({ events: ["a"], answers: ["x"], index: 1 }),
  );
}

function rememberAllLines(date: string): void {
  for (const key of DAILY_GAMES) {
    rememberDailySetLine(
      date,
      statsGameId(key),
      `K-pop Quiz #55 · ${key}\nline\nhttps://kpopquiz.online/pt-br/?s=quiz`,
    );
  }
}

function gameShares(date: string, locale: "pt-BR" | "en"): Record<SeoRouteKey, string> {
  const m = getMessages(locale);
  const header = {
    quiz: m.shareDailyHeader(date, 8, 10),
    grid: m.gridShareHeader(date, 7, 9),
    connections: m.connectionsShareHeader(date),
    nameGuess: m.nameGuessShareHeader(date, "3/6"),
    wordSearch: m.wordSearchShareHeader(date, 5, 5, "02:15"),
    mapPilot: m.mapShareHeader(date),
    timeline: `K-pop Quiz #53 · ${m.gameTimeline}`,
    code: m.codeShareHeader(date),
    crossword: `K-pop Quiz #8 · ${m.gameCrossword}`,
    strands: m.strandsShareHeader(date, 6, 6, "03:00"),
  } satisfies Record<SeoRouteKey, string>;
  const shares = {} as Record<SeoRouteKey, string>;
  for (const key of DAILY_GAMES) shares[key] = `${header[key]}\n🟩🟩\n${seoShareUrl(key, locale)}`;
  return shares;
}

describe("daily set", () => {
  afterEach(() => {
    localStorage.clear();
    vi.useRealTimers();
  });

  it("is complete only when every daily game of the date is finished", () => {
    expect(isDailySetComplete(TODAY)).toBe(false);
    recordGameFinish("quiz", true, TODAY);
    expect(isDailySetComplete(TODAY)).toBe(false);
    finishAllDaily(TODAY);
    expect(isDailySetComplete(TODAY)).toBe(true);
  });

  it("ignores free play when judging the set", () => {
    for (const id of ALL_GAME_IDS) recordGameFinish(id, true);
    expect(isDailySetComplete(TODAY)).toBe(false);
  });

  it("counts a completed set once per date; replay does not duplicate", () => {
    finishAllDaily(TODAY);
    expect(recordDailySetComplete(TODAY)).toBe(true);
    expect(loadPlayerStats().dailySetsCompleted).toBe(1);
    expect(loadPlayerStats().lastDailySetDate).toBe(TODAY);
    expect(recordDailySetComplete(TODAY)).toBe(false);
    expect(loadPlayerStats().dailySetsCompleted).toBe(1);

    const next = "2026-11-11";
    finishAllDaily(next);
    expect(recordDailySetComplete(next)).toBe(true);
    expect(loadPlayerStats().dailySetsCompleted).toBe(2);
  });

  it("does not record a set while a game is still missing", () => {
    for (const id of ALL_GAME_IDS.filter((id) => id !== "crossword")) {
      recordGameFinish(id, true, TODAY);
    }
    localStorage.setItem(
      mapPilotStorageKey(TODAY),
      JSON.stringify({ events: ["a"], answers: ["x"], index: 1 }),
    );
    expect(recordDailySetComplete(TODAY)).toBe(false);
    expect(loadPlayerStats().dailySetsCompleted).toBe(0);
  });

  it("completes the set when Strands is omitted and every published game is finished", () => {
    const omitted = new Set<SeoRouteKey>(["strands"]);
    for (const id of ALL_GAME_IDS.filter((id) => id !== "strands")) {
      recordGameFinish(id, true, TODAY);
    }
    localStorage.setItem(
      mapPilotStorageKey(TODAY),
      JSON.stringify({ events: ["a"], answers: ["x"], index: 1 }),
    );
    expect(isDailySetComplete(TODAY, omitted)).toBe(true);
    expect(recordDailySetComplete(TODAY, false, omitted)).toBe(true);
    expect(loadPlayerStats().dailySetsCompleted).toBe(1);
    expect(loadPlayerStats().lastDailySetDate).toBe(TODAY);
  });

  it("completes the set when crossword is omitted and the other published games are finished", () => {
    const omitted = new Set<SeoRouteKey>(["crossword"]);
    for (const id of ALL_GAME_IDS.filter((id) => id !== "crossword")) {
      recordGameFinish(id, true, TODAY);
    }
    localStorage.setItem(
      mapPilotStorageKey(TODAY),
      JSON.stringify({ events: ["a"], answers: ["x"], index: 1 }),
    );
    expect(isDailySetComplete(TODAY, omitted)).toBe(true);
    expect(isDailySetComplete(TODAY)).toBe(false);
  });

  it("still requires every game when the omission set is empty", () => {
    for (const id of ALL_GAME_IDS.filter((id) => id !== "strands")) {
      recordGameFinish(id, true, TODAY);
    }
    localStorage.setItem(
      mapPilotStorageKey(TODAY),
      JSON.stringify({ events: ["a"], answers: ["x"], index: 1 }),
    );
    expect(isDailySetComplete(TODAY)).toBe(false);
    expect(isDailySetComplete(TODAY, new Set())).toBe(false);
  });

  it("includes strands in the day share when every game has a remembered line", () => {
    finishAllDaily(TODAY);
    rememberAllLines(TODAY);
    const text = buildDailySetShareText(TODAY, "pt-BR");
    expect(text).toContain("\nstrands\nline\n");
  });

  it("leaves an omitted game out of the day share", () => {
    const omitted = new Set<SeoRouteKey>(["strands"]);
    for (const id of ALL_GAME_IDS.filter((id) => id !== "strands")) {
      recordGameFinish(id, true, TODAY);
    }
    localStorage.setItem(
      mapPilotStorageKey(TODAY),
      JSON.stringify({ events: ["a"], answers: ["x"], index: 1 }),
    );
    for (const key of DAILY_GAMES.filter((key) => key !== "strands")) {
      rememberDailySetLine(
        TODAY,
        statsGameId(key),
        `K-pop Quiz · ${key}\nline\nhttps://kpopquiz.online/pt-br/?s=quiz`,
      );
    }
    const text = buildDailySetShareText(TODAY, "pt-BR", false, omitted);
    expect(text).toContain("\ncrossword\nline\n");
    expect(text).not.toContain("strands");
  });

  it("strips the trailing share URL and builds the day summary", () => {
    expect(stripShareUrl("body\nhttps://kpopquiz.online/pt-br/?s=quiz")).toBe("body");
    finishAllDaily(TODAY);
    rememberAllLines(TODAY);
    const text = buildDailySetShareText(TODAY, "pt-BR");
    expect(text?.split("\n")[0]).toBe("K-pop Quiz · 10 de nov. de 2026");
    expect(text).toContain("\nquiz\nline\n");
    expect(text).toContain("\ncrossword\nline\n");
    expect(text).not.toMatch(/#\d+/);
    expect(text?.endsWith("\nhttps://kpopquiz.online/pt-br/?s=quiz")).toBe(true);
    expect(text?.match(/https:\/\//g)?.length).toBe(1);
  });

  it("drops only the leading K-pop Quiz #N from a game's line", () => {
    expect(dailySetLine("K-pop Quiz #73 · Grade\n7/9")).toBe("Grade\n7/9");
    expect(dailySetLine("K-pop Quiz · Grade\n7/9")).toBe("Grade\n7/9");
    expect(dailySetLine("Grade\nK-pop Quiz #2 · x")).toBe("Grade\nK-pop Quiz #2 · x");
  });

  for (const [locale, header, url] of [
    ["pt-BR", "K-pop Quiz · 10 de nov. de 2026", "https://kpopquiz.online/pt-br/?s=quiz"],
    ["en", "K-pop Quiz · Nov 10, 2026", "https://kpopquiz.online/en/?s=quiz"],
  ] as const) {
    it(`${locale}: opens the day with the date and lists each game without #N`, () => {
      finishAllDaily(TODAY);
      const shares = gameShares(TODAY, locale);
      for (const key of DAILY_GAMES) rememberDailySetLine(TODAY, statsGameId(key), shares[key]);
      const text = buildDailySetShareText(TODAY, locale) ?? "";
      const lines = text.split("\n");
      expect(lines[0]).toBe(header);
      expect(lines.filter((line) => /#\d+/.test(line))).toEqual([]);
      expect(lines.filter((line) => line.startsWith("K-pop Quiz"))).toEqual([header]);
      expect(lines.at(-1)).toBe(url);
      expect(text.match(/https:\/\//g)).toHaveLength(1);
      const m = getMessages(locale);
      for (const name of [m.gameGrid, m.gameCrossword, m.gameTimeline]) expect(lines).toContain(name);
    });

    it(`${locale}: each game's own share keeps K-pop Quiz #N · <Jogo>`, () => {
      const date = "2026-12-10";
      finishAllDaily(date);
      const shares = gameShares(date, locale);
      for (const key of DAILY_GAMES) rememberDailySetLine(date, statsGameId(key), shares[key]);
      buildDailySetShareText(date, locale);
      const m = getMessages(locale);
      expect(shares.grid.split("\n")[0]).toBe(`K-pop Quiz #85 · ${m.gameGrid}`);
      expect(shares.quiz.split("\n")[0]).toBe(`K-pop Quiz #84 · ${m.gameQuiz}`);
      for (const key of DAILY_GAMES) expect(shares[key]).toMatch(/^K-pop Quiz #\d+ · \S/);
      expect(loadPlayerStats().dailySetLines?.[date]?.grid).toBe(stripShareUrl(shares.grid));
    });
  }

  it("dates the day in Brasilia even when the device is in another time zone", () => {
    const previousTz = process.env.TZ;
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      for (const [tz, instant, expectedDate] of [
        ["Asia/Tokyo", "2026-11-11T01:30:00Z", "2026-11-10"],
        ["Pacific/Honolulu", "2026-11-11T03:30:00Z", "2026-11-11"],
      ] as const) {
        localStorage.clear();
        process.env.TZ = tz;
        vi.setSystemTime(new Date(instant));
        const date = dailyReferenceDate();
        expect(date).toBe(expectedDate);
        const deviceDay = Number(
          new Intl.DateTimeFormat("en-CA", { timeZone: tz, day: "2-digit" }).format(new Date()),
        );
        expect(deviceDay).not.toBe(Number(date.slice(8)));
        finishAllDaily(date);
        rememberAllLines(date);
        const day = Number(date.slice(8));
        expect(buildDailySetShareText(date, "pt-BR")?.split("\n")[0]).toBe(`K-pop Quiz · ${day} de nov. de 2026`);
        expect(buildDailySetShareText(date, "en")?.split("\n")[0]).toBe(`K-pop Quiz · Nov ${day}, 2026`);
      }
    } finally {
      vi.useRealTimers();
      if (previousTz === undefined) delete process.env.TZ;
      else process.env.TZ = previousTz;
    }
  });

  it("returns no day text for an impossible date", () => {
    expect(buildDailySetShareText("2026-02-30", "pt-BR", true)).toBeNull();
  });

  it("round-trips the new fields through exportPlayerStatsJson and parsePlayerStatsJson", () => {
    finishAllDaily(TODAY);
    rememberDailySetLine(TODAY, "quiz", "Quiz body\nhttps://example.test/");
    recordDailySetComplete(TODAY);
    const exported = exportPlayerStatsJson();
    resetPlayerStats();
    expect(loadPlayerStats().dailySetsCompleted).toBe(0);
    const parsed = parsePlayerStatsJson(exported);
    expect(parsed).toEqual(expect.objectContaining({ success: true }));
    if (!parsed.success) throw new Error("fixture must parse");
    expect(applyPlayerStatsFile(parsed.file)).toEqual({ success: true });
    const restored = loadPlayerStats();
    expect(restored.dailySetsCompleted).toBe(1);
    expect(restored.lastDailySetDate).toBe(TODAY);
    expect(restored.dailySetLines?.[TODAY]?.quiz).toBe("Quiz body");
  });

  it("builds the day share when the caller confirms the set before the last flush", () => {
    finishAllDaily(TODAY);
    // Drop crossword from stats so isDailySetComplete is false, as on the
    // last game before useRecordDailyMatch runs.
    const stats = loadPlayerStats();
    delete stats.games.crossword.lastPlayedDate;
    savePlayerStats(stats);
    rememberAllLines(TODAY);
    expect(isDailySetComplete(TODAY)).toBe(false);
    expect(buildDailySetShareText(TODAY, "pt-BR")).toBeNull();
    const text = buildDailySetShareText(TODAY, "pt-BR", true);
    expect(text?.split("\n")[0]).toBe("K-pop Quiz · 10 de nov. de 2026");
    expect(text).toContain("\ncrossword\nline\n");
  });

  it("records the board date even after Sao Paulo midnight on the clock", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    // 00:01 on 2026-11-11 in America/Sao_Paulo.
    vi.setSystemTime(new Date("2026-11-11T03:01:00Z"));
    finishAllDaily("2026-11-10");
    expect(recordDailySetComplete("2026-11-10")).toBe(true);
    expect(loadPlayerStats().lastDailySetDate).toBe("2026-11-10");
    expect(isDailySetComplete("2026-11-11")).toBe(false);
  });

  it("tolerates corrupted daily set fields in local storage", () => {
    const base = createInitialPlayerStats();
    for (const bad of ["x", -1, 1.5] as const) {
      localStorage.setItem(
        PLAYER_STATS_STORAGE_KEY,
        JSON.stringify({ ...base, dailySetsCompleted: bad }),
      );
      expect(loadPlayerStats().dailySetsCompleted).toBe(0);
    }
    localStorage.setItem(
      PLAYER_STATS_STORAGE_KEY,
      JSON.stringify({
        ...base,
        dailySetsCompleted: 2,
        lastDailySetDate: "not-a-date",
        dailySetLines: ["array"],
      }),
    );
    const cleaned = loadPlayerStats();
    expect(cleaned.dailySetsCompleted).toBe(2);
    expect(cleaned).not.toHaveProperty("lastDailySetDate");
    expect(cleaned).not.toHaveProperty("dailySetLines");
    localStorage.setItem(
      PLAYER_STATS_STORAGE_KEY,
      JSON.stringify({
        ...base,
        dailySetLines: {
          "not-a-date": { quiz: "bad key" },
          "2026-11": { quiz: "short key" },
          [TODAY]: { quiz: "ok" },
        },
      }),
    );
    expect(loadPlayerStats().dailySetLines).toEqual({ [TODAY]: { quiz: "ok" } });
  });
});
