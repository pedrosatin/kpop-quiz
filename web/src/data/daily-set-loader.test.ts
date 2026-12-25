import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DAILY_SET_GAME_TO_ROUTE,
  DAILY_SET_VERSION,
  isDailySetRecord,
  loadDailySetRequirement,
  REQUIRE_ALL_DAILY_GAMES,
} from "./daily-set-loader";
import { setPublishedDailyDatesForTests } from "./published-daily-dates";

const TODAY = "2026-11-21";
const TOMORROW = "2026-11-22";
const YESTERDAY = "2026-11-20";

function record(referenceDate: string, omitted: Record<string, string> = {}) {
  return {
    schema_version: DAILY_SET_VERSION,
    reference_date: referenceDate,
    omitted,
  };
}

function routeFetch(routes: Record<string, unknown | number>) {
  return vi.fn<(url: string) => Promise<Response>>(async (url: string) => {
    if (!(url in routes)) return new Response(null, { status: 404 });
    const body = routes[url];
    if (typeof body === "number") return new Response(null, { status: body });
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });
}

describe("isDailySetRecord", () => {
  it("accepts the published empty-omission shape", () => {
    expect(isDailySetRecord(record(TODAY))).toBe(true);
  });

  it("rejects extra fields, unknown games, and another date shape", () => {
    expect(isDailySetRecord({ ...record(TODAY), extra: true })).toBe(false);
    expect(isDailySetRecord(record(TODAY, { "not-a-game": "x" }))).toBe(false);
    expect(isDailySetRecord(record(TODAY, { strands: "" }))).toBe(false);
    expect(isDailySetRecord(record(TODAY, { strands: "line\nbreak" }))).toBe(false);
    expect(
      isDailySetRecord({
        schema_version: "other",
        reference_date: TODAY,
        omitted: {},
      }),
    ).toBe(false);
  });

  it("rejects an omitted map that is not a record, covers every game, or hides control characters", () => {
    expect(isDailySetRecord({ ...record(TODAY), omitted: [] })).toBe(false);
    const everyGame = Object.fromEntries(
      Object.keys(DAILY_SET_GAME_TO_ROUTE).map((game) => [game, "generation failed"]),
    );
    expect(isDailySetRecord(record(TODAY, everyGame))).toBe(false);
    expect(isDailySetRecord(record(TODAY, { strands: "lin\u0000e" }))).toBe(false);
    expect(isDailySetRecord(record(TODAY, { strands: "rea\u007Fe" }))).toBe(false);
    expect(isDailySetRecord(record(TODAY, { strands: "failed " }))).toBe(false);
  });

  it("reads the published daily-set artifact with the current schema version", () => {
    const published = JSON.parse(
      readFileSync(join(__dirname, "..", "..", "public", "data", "daily-set.json"), "utf-8"),
    );
    expect(published.schema_version).toBe("kpop-daily-set-v1");
    expect(isDailySetRecord(published)).toBe(true);
  });

  it("requires no game and answers membership checks like an empty set", () => {
    expect(REQUIRE_ALL_DAILY_GAMES.omitted.has("quiz")).toBe(false);
    expect([...REQUIRE_ALL_DAILY_GAMES.omitted]).toEqual([]);
  });
});

describe("loadDailySetRequirement", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setPublishedDailyDatesForTests(null);
  });

  it("reads each daily-set URL once when the header and the hub ask together", async () => {
    const fetch = routeFetch({ "/data/daily-set.json": record(YESTERDAY), "/data/next/daily-set.json": record(TODAY, { strands: "generation failed" }) });
    vi.stubGlobal("fetch", fetch);
    const [header, hub] = await Promise.all([loadDailySetRequirement("/", TODAY), loadDailySetRequirement("/", TODAY)]);
    expect([...header.omitted]).toEqual(["strands"]);
    expect([...hub.omitted]).toEqual(["strands"]);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/data/daily-set.json", "/data/next/daily-set.json"]);
  });

  it("goes straight to next/ when its baked date is today", async () => {
    setPublishedDailyDatesForTests({ main: YESTERDAY, next: TODAY });
    const fetch = routeFetch({
      "/data/daily-set.json": record(YESTERDAY),
      "/data/next/daily-set.json": record(TODAY, { strands: "generation failed (ValueError)" }),
    });
    vi.stubGlobal("fetch", fetch);
    const result = await loadDailySetRequirement("/", TODAY);
    expect([...result.omitted]).toEqual(["strands"]);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/data/next/daily-set.json"]);
  });

  it("goes straight to data/ when its baked date is today", async () => {
    setPublishedDailyDatesForTests({ main: TODAY, next: TOMORROW });
    const fetch = routeFetch({
      "/data/daily-set.json": record(TODAY, { crossword: "generation failed (ValueError)" }),
      "/data/next/daily-set.json": record(TOMORROW),
    });
    vi.stubGlobal("fetch", fetch);
    const result = await loadDailySetRequirement("/", TODAY);
    expect([...result.omitted]).toEqual(["crossword"]);
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/data/daily-set.json"]);
  });

  it("returns omitted SeoRouteKeys for today's main record", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/daily-set.json": record(TODAY, { strands: "generation failed (ValueError)" }),
    }));
    const result = await loadDailySetRequirement("/", TODAY);
    expect([...result.omitted]).toEqual(["strands"]);
  });

  it("maps code-groups and name-guess to the web route keys", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/daily-set.json": record(TODAY, {
        "code-groups": "generation failed (ValueError)",
        "name-guess": "generation failed (OSError)",
      }),
    }));
    const result = await loadDailySetRequirement("/", TODAY);
    expect([...result.omitted].sort()).toEqual(["code", "nameGuess"]);
  });

  it("requires every game when the record is absent", async () => {
    vi.stubGlobal("fetch", routeFetch({}));
    await expect(loadDailySetRequirement("/", TODAY)).resolves.toEqual(REQUIRE_ALL_DAILY_GAMES);
  });

  it("requires every game when the record is invalid JSON or shape", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not-json", { status: 200, headers: { "content-type": "application/json" } })),
    );
    await expect(loadDailySetRequirement("/", TODAY)).resolves.toEqual(REQUIRE_ALL_DAILY_GAMES);

    vi.stubGlobal("fetch", routeFetch({
      "/data/daily-set.json": { ...record(TODAY), omitted: { strands: "ok" }, extra: 1 },
    }));
    await expect(loadDailySetRequirement("/", TODAY)).resolves.toEqual(REQUIRE_ALL_DAILY_GAMES);
  });

  it("requires every game when the main record is for another day and next is absent", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/daily-set.json": record(YESTERDAY, { strands: "generation failed (ValueError)" }),
    }));
    await expect(loadDailySetRequirement("/", TODAY)).resolves.toEqual(REQUIRE_ALL_DAILY_GAMES);
  });

  it("uses next/ when its reference_date is today and main is still yesterday", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/daily-set.json": record(YESTERDAY),
      "/data/next/daily-set.json": record(TODAY, { strands: "generation failed (ValueError)" }),
    }));
    const result = await loadDailySetRequirement("/", TODAY);
    expect([...result.omitted]).toEqual(["strands"]);
  });

  it("uses next/ when main is missing and next is today", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/daily-set.json": record(TODAY, { crossword: "generation failed (ValueError)" }),
    }));
    const result = await loadDailySetRequirement("/", TODAY);
    expect([...result.omitted]).toEqual(["crossword"]);
  });

  it("ignores next/ while its date is still tomorrow", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/daily-set.json": record(TODAY),
      "/data/next/daily-set.json": record(TOMORROW, { strands: "generation failed (ValueError)" }),
    }));
    const result = await loadDailySetRequirement("/", TODAY);
    expect([...result.omitted]).toEqual([]);
  });

  it("requires every game after Sao Paulo midnight when only tomorrow's next/ exists", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/daily-set.json": record(TOMORROW, { strands: "generation failed (ValueError)" }),
    }));
    await expect(loadDailySetRequirement("/", TODAY)).resolves.toEqual(REQUIRE_ALL_DAILY_GAMES);
  });

  it("requires every game when fetch throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("network");
    }));
    await expect(loadDailySetRequirement("/", TODAY)).resolves.toEqual(REQUIRE_ALL_DAILY_GAMES);
  });

  it("requires every game when the main copy answers with a server error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(record(TODAY, { strands: "generation failed" })), {
        status: 500,
        headers: { "content-type": "application/json" },
      })),
    );
    await expect(loadDailySetRequirement("/", TODAY)).resolves.toEqual(REQUIRE_ALL_DAILY_GAMES);
  });

  it("requires every game when the main record is dated in the future", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/daily-set.json": record(TOMORROW, { strands: "generation failed" }),
      "/data/next/daily-set.json": record(TODAY, { strands: "generation failed" }),
    }));
    await expect(loadDailySetRequirement("/", TODAY)).resolves.toEqual(REQUIRE_ALL_DAILY_GAMES);
  });

  it("ignores a baked next/ copy whose record is not today's", async () => {
    setPublishedDailyDatesForTests({ main: null, next: TODAY });
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/daily-set.json": record(YESTERDAY, { strands: "generation failed" }),
    }));
    await expect(loadDailySetRequirement("/", TODAY)).resolves.toEqual(REQUIRE_ALL_DAILY_GAMES);
  });
});
