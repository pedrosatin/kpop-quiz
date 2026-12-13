import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { listConnectionsArchiveDates } from "../data/connections-archive-dates";
import {
  CONNECTIONS_ARCHIVE_PATHS,
  connectionsArchiveDates,
  connectionsArchiveDayPath,
  connectionsArchiveFilename,
  connectionsArchiveRound,
  connectionsArchiveShareUrl,
  isArchivedDay,
} from "./connections-archive";
import { markGameMatchRecorded } from "./player-stats";

describe("Connections archive paths and dates", () => {
  afterEach(() => localStorage.clear());

  it("names one page per locale and day", () => {
    expect(CONNECTIONS_ARCHIVE_PATHS).toEqual({ "pt-BR": "/pt-br/conexoes/arquivo/", en: "/en/connections/archive/" });
    expect(connectionsArchiveDayPath("2026-11-28", "pt-BR")).toBe("/pt-br/conexoes/arquivo/2026-11-28/");
    expect(connectionsArchiveDayPath("2026-11-28", "en")).toBe("/en/connections/archive/2026-11-28/");
    expect(connectionsArchiveFilename("2026-11-28")).toBe("connections.2026-11-28.json");
    expect(connectionsArchiveShareUrl("2026-11-28", "en")).toBe(
      "https://kpopquiz.online/en/connections/archive/2026-11-28/?s=connections",
    );
  });

  it("refuses a date that is not a calendar day", () => {
    for (const date of ["2026-02-30", "2026-9-01", "daily", "../x"]) {
      expect(() => connectionsArchiveFilename(date)).toThrow(`invalid archive date: ${date}`);
      expect(() => connectionsArchiveDayPath(date, "pt-BR")).toThrow(`invalid archive date: ${date}`);
    }
  });

  it("lists the dated boards newest first and ignores every other file", () => {
    expect(connectionsArchiveDates([
      "connections.daily.json",
      "connections.2026-11-20.json",
      "connections.2026-11-28.json",
      "connections.2026-02-30.json",
      "connections.2026-11-27.json.tmp",
      "grid-publication.2026-11-29.json",
      "connections.2026-11-28.json",
    ])).toEqual(["2026-11-28", "2026-11-20"]);
  });

  it("reads the dated boards of a data directory at build time", () => {
    const dir = mkdtempSync(join(tmpdir(), "connections-archive-"));
    try {
      for (const name of ["connections.daily.json", "connections.2026-11-27.json", "connections.2026-11-28.json"]) {
        writeFileSync(join(dir, name), "{}");
      }
      expect(listConnectionsArchiveDates(dir)).toEqual(["2026-11-28", "2026-11-27"]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps today and later days out of the archive", () => {
    expect(isArchivedDay("2026-11-28", "2026-11-29")).toBe(true);
    expect(isArchivedDay("2026-11-29", "2026-11-29")).toBe(false);
    expect(isArchivedDay("2026-11-30", "2026-11-29")).toBe(false);
  });

  it("plays an archived day as free play, unless the date already counted as the daily match", () => {
    expect(connectionsArchiveRound("2026-11-20", "connections-abc")).toEqual({ matchId: "archive-2026-11-20" });
    markGameMatchRecorded("connections", "daily-2026-11-20");
    expect(connectionsArchiveRound("2026-11-20", "connections-abc")).toBeNull();
    markGameMatchRecorded("connections", "connections-legacy");
    expect(connectionsArchiveRound("2026-11-21", "connections-legacy")).toBeNull();
  });
});
