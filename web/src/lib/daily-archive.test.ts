import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listArchiveDates } from "../data/archive-dates";
import {
  ARCHIVE_GAME_META,
  ARCHIVE_GAMES,
  ARCHIVE_PATHS,
  archiveDates,
  archiveDayPath,
  archiveFilename,
  archiveRound,
  archiveShareUrl,
  isArchivedDay,
} from "./daily-archive";
import { markGameMatchRecorded } from "./player-stats";

describe("daily archive paths and dates", () => {
  afterEach(() => localStorage.clear());

  it("covers every runner board game and names one list page per locale", () => {
    expect([...ARCHIVE_GAMES]).toEqual([
      "grid",
      "connections",
      "nameGuess",
      "wordSearch",
      "timeline",
      "code",
      "crossword",
      "strands",
    ]);
    expect(ARCHIVE_PATHS.grid).toEqual({ "pt-BR": "/pt-br/grid/arquivo/", en: "/en/grid/archive/" });
    expect(ARCHIVE_PATHS.code).toEqual({ "pt-BR": "/pt-br/codigo/arquivo/", en: "/en/code/archive/" });
    expect(ARCHIVE_PATHS.strands).toEqual({
      "pt-BR": "/pt-br/palavras-conectadas/arquivo/",
      en: "/en/strands/archive/",
    });
  });

  it("names the dated board and the day page from the game prefix", () => {
    expect(archiveFilename("nameGuess", "2026-11-28")).toBe("name-guess.2026-11-28.json");
    expect(archiveFilename("code", "2026-11-28")).toBe("code-groups.2026-11-28.json");
    expect(archiveDayPath("timeline", "2026-11-28", "pt-BR")).toBe(
      "/pt-br/linha-do-tempo/arquivo/2026-11-28/",
    );
    expect(archiveShareUrl("wordSearch", "2026-11-28", "en")).toBe(
      "https://kpopquiz.online/en/word-search/archive/2026-11-28/?s=word-search",
    );
  });

  it("refuses a date that is not a calendar day", () => {
    for (const date of ["2026-02-30", "2026-9-01", "daily", "../x"]) {
      expect(() => archiveFilename("grid", date)).toThrow(`invalid archive date: ${date}`);
      expect(() => archiveDayPath("grid", date, "pt-BR")).toThrow(`invalid archive date: ${date}`);
    }
  });

  it("lists the dated boards newest first and ignores publication records", () => {
    expect(
      archiveDates("grid", [
        "grid.daily.json",
        "grid.2026-11-20.json",
        "grid.2026-11-28.json",
        "grid.2026-02-30.json",
        "grid-publication.2026-11-29.json",
        "crossword-publication.2026-11-28.json",
        "grid.2026-11-28.json",
      ]),
    ).toEqual(["2026-11-28", "2026-11-20"]);
  });

  it("reads the dated boards of a data directory at build time", () => {
    const dir = mkdtempSync(join(tmpdir(), "daily-archive-"));
    try {
      for (const name of ["name-guess.daily.json", "name-guess.2026-11-27.json", "name-guess.2026-11-28.json"]) {
        writeFileSync(join(dir, name), "{}");
      }
      expect(listArchiveDates("nameGuess", dir)).toEqual(["2026-11-28", "2026-11-27"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps today and later days out of the archive", () => {
    expect(isArchivedDay("2026-11-28", "2026-11-29")).toBe(true);
    expect(isArchivedDay("2026-11-29", "2026-11-29")).toBe(false);
    expect(isArchivedDay("2026-11-30", "2026-11-29")).toBe(false);
  });

  it.each(ARCHIVE_GAMES)(
    "plays an archived %s day as free play, unless the date already counted as the daily match",
    (game) => {
      expect(archiveRound(game, "2026-11-20", `${ARCHIVE_GAME_META[game].gameId}-abc`)).toEqual({
        matchId: "archive-2026-11-20",
      });
      markGameMatchRecorded(ARCHIVE_GAME_META[game].gameId, `daily-2026-11-20`);
      expect(archiveRound(game, "2026-11-20", `${ARCHIVE_GAME_META[game].gameId}-abc`)).toBeNull();
    },
  );
});
