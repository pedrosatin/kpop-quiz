import { afterEach, describe, expect, it, vi } from "vitest";
import {
  dailyReferenceDate,
  isMissingDailyResponse,
  loadDailyBoard,
  loadNextDailyWhenMissing,
  preferNextDaily,
  secondsUntilNextDaily,
  staleDailyDate,
} from "./daily-artifact";
import { loadQuizSession, loadQuizSessionWithAvailability, QuizArtifactError } from "./session-loader";
import { setPublishedDailyDatesForTests } from "./published-daily-dates";
import ptSession from "../tests/fixtures/session.pt-BR.standard.cfd5c3457b985e8171255a5b4fe7b8328ef25c5f5d9e5a4632f5179120fc1d47.json";
import manifest from "../tests/fixtures/manifest-v2.json";

type Dated = { reference_date: string; label: string };
const isDated = (value: unknown): value is Dated =>
  typeof value === "object" && value !== null && typeof (value as Dated).reference_date === "string";

function routeFetch(routes: Record<string, unknown>) {
  return vi.fn<(url: string) => Promise<Response>>(async (url: string) => {
    if (!(url in routes)) return new Response(null, { status: 404 });
    const body = routes[url];
    // jsdom and Node use different Uint8Array realms, so check with isView.
    return new Response(ArrayBuffer.isView(body) ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body));
  });
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function dailyArtifacts(date: string) {
  const session = structuredClone(ptSession);
  session.config.seed = `kpop-daily-${date}`;
  const bytes = new TextEncoder().encode(`${JSON.stringify(session)}\n`);
  const hash = await sha256(bytes);
  const dailyManifest = structuredClone(manifest);
  const path = `session.daily.pt-BR.standard.${hash}.json`;
  dailyManifest.sessions["daily.pt-BR.standard"] = {
    path,
    sha256: hash,
    session_id: session.session_id,
  };
  return { manifest: dailyManifest, path, bytes };
}

describe("daily reference date", () => {
  it("follows the Sao Paulo calendar", () => {
    expect(dailyReferenceDate(new Date("2026-09-26T02:30:00Z"))).toBe("2026-09-25");
    expect(dailyReferenceDate(new Date("2026-09-26T03:30:00Z"))).toBe("2026-09-26");
  });
});

describe("secondsUntilNextDaily", () => {
  it("counts down to midnight in Sao Paulo", () => {
    expect(secondsUntilNextDaily(new Date("2026-11-10T23:00:00Z"))).toBe(4 * 3600);
    expect(secondsUntilNextDaily(new Date("2026-11-11T02:59:59Z"))).toBe(1);
    expect(secondsUntilNextDaily(new Date("2026-11-11T03:00:00Z"))).toBe(86400);
  });

  it("keeps UTC-3 on dates that had daylight saving time before 2019", () => {
    // Summer time used to start on the first Sunday of November and end in February.
    expect(secondsUntilNextDaily(new Date("2026-11-01T03:00:00Z"))).toBe(86400);
    expect(secondsUntilNextDaily(new Date("2027-01-15T15:00:00Z"))).toBe(12 * 3600);
  });
});

describe("isMissingDailyResponse", () => {
  const response = (status: number, contentType?: string) =>
    new Response(status === 204 ? null : "{}", {
      status,
      headers: contentType ? { "content-type": contentType } : {},
    });

  it.each([
    { status: 404, contentType: undefined, missing: true, label: "a 404" },
    { status: 200, contentType: "text/html; charset=utf-8", missing: true, label: "an HTML fallback page" },
    { status: 200, contentType: "application/json", missing: false, label: "a JSON file" },
    { status: 200, contentType: undefined, missing: false, label: "a body with no content type" },
    { status: 403, contentType: undefined, missing: false, label: "a 403" },
    { status: 500, contentType: "text/html", missing: false, label: "a 500 error page" },
    { status: 503, contentType: undefined, missing: false, label: "a 503" },
  ])("treats $label as missing: $missing", ({ status, contentType, missing }) => {
    expect(isMissingDailyResponse(response(status, contentType))).toBe(missing);
  });
});

describe("loadNextDailyWhenMissing", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads next/ when its day has arrived", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/grid.daily.json": { reference_date: "2026-09-25", label: "next" },
    }));
    await expect(loadNextDailyWhenMissing("grid.daily.json", "/", isDated, "2026-09-25"))
      .resolves.toMatchObject({ label: "next" });
  });

  it("returns null before midnight when next/ is still tomorrow", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/grid.daily.json": { reference_date: "2026-09-26", label: "next" },
    }));
    await expect(loadNextDailyWhenMissing("grid.daily.json", "/", isDated, "2026-09-25"))
      .resolves.toBeNull();
  });

  it("returns null when next/ is missing or invalid", async () => {
    vi.stubGlobal("fetch", routeFetch({}));
    await expect(loadNextDailyWhenMissing("grid.daily.json", "/", isDated, "2026-09-25"))
      .resolves.toBeNull();
    vi.stubGlobal("fetch", routeFetch({ "/data/next/grid.daily.json": { label: "no date" } }));
    await expect(loadNextDailyWhenMissing("grid.daily.json", "/", isDated, "2026-09-25"))
      .resolves.toBeNull();
  });

  it("notes an earlier next/ board as stale", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/grid.daily.json": { reference_date: "2026-09-24", label: "old" },
    }));
    const board = await loadNextDailyWhenMissing("grid.daily.json", "/", isDated, "2026-09-25");
    expect(board?.label).toBe("old");
    expect(staleDailyDate(board)).toBe("2026-09-24");
  });
});

describe("preferNextDaily", () => {
  afterEach(() => vi.unstubAllGlobals());
  const current: Dated = { reference_date: "2026-09-24", label: "main" };

  it("keeps a current artifact without fetching next/", async () => {
    const fetch = routeFetch({});
    vi.stubGlobal("fetch", fetch);
    await expect(preferNextDaily({ ...current, reference_date: "2026-09-25" }, "grid.daily.json", "/", isDated, "2026-09-25"))
      .resolves.toMatchObject({ label: "main" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("switches to next/ once its day arrives", async () => {
    vi.stubGlobal("fetch", routeFetch({ "/base/data/next/grid.daily.json": { reference_date: "2026-09-25", label: "next" } }));
    await expect(preferNextDaily(current, "grid.daily.json", "/base", isDated, "2026-09-25"))
      .resolves.toMatchObject({ label: "next" });
  });

  it("never shows a future day", async () => {
    vi.stubGlobal("fetch", routeFetch({ "/data/next/grid.daily.json": { reference_date: "2026-09-26", label: "next" } }));
    await expect(preferNextDaily(current, "grid.daily.json", "/", isDated, "2026-09-25"))
      .resolves.toMatchObject({ label: "main" });
  });

  it("keeps the main artifact when next/ is missing or invalid", async () => {
    vi.stubGlobal("fetch", routeFetch({}));
    await expect(preferNextDaily(current, "grid.daily.json", "/", isDated, "2026-09-25")).resolves.toBe(current);
    vi.stubGlobal("fetch", routeFetch({ "/data/next/grid.daily.json": { label: "no date" } }));
    await expect(preferNextDaily(current, "grid.daily.json", "/", isDated, "2026-09-25")).resolves.toBe(current);
  });
});

describe("preferNextDaily and the board of an earlier day", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("notes the main board as stale when next/ has no board for today", async () => {
    vi.stubGlobal("fetch", routeFetch({}));
    const board = await preferNextDaily({ reference_date: "2026-09-24", label: "main" }, "grid.daily.json", "/", isDated, "2026-09-25");
    expect(staleDailyDate(board)).toBe("2026-09-24");
  });

  it("notes next/ as stale when it is newer than the main board but still not today's", async () => {
    vi.stubGlobal("fetch", routeFetch({ "/data/next/grid.daily.json": { reference_date: "2026-09-24", label: "next" } }));
    const board = await preferNextDaily({ reference_date: "2026-09-23", label: "main" }, "grid.daily.json", "/", isDated, "2026-09-25");
    expect(board.label).toBe("next");
    expect(staleDailyDate(board)).toBe("2026-09-24");
  });

  it("takes today's board from the main directory or from next/ after midnight", async () => {
    vi.stubGlobal("fetch", routeFetch({ "/data/next/grid.daily.json": { reference_date: "2026-09-25", label: "next" } }));
    const main = await preferNextDaily({ reference_date: "2026-09-25", label: "main" }, "grid.daily.json", "/", isDated, "2026-09-25");
    const next = await preferNextDaily({ reference_date: "2026-09-24", label: "main" }, "grid.daily.json", "/", isDated, "2026-09-25");
    expect(next.label).toBe("next");
    expect(staleDailyDate(main)).toBeUndefined();
    expect(staleDailyDate(next)).toBeUndefined();
  });

  it("knows nothing of a board that no loader served", () => {
    expect(staleDailyDate({ reference_date: "2020-01-01" })).toBeUndefined();
    expect(staleDailyDate(null)).toBeUndefined();
  });
});

describe("daily quiz session published ahead", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("loads the next/ session after midnight in Sao Paulo", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T04:00:00Z"));
    const main = await dailyArtifacts("2026-09-24");
    const next = await dailyArtifacts("2026-09-25");
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": main.manifest,
      [`/data/${main.path}`]: main.bytes,
      "/data/next/manifest-v2.json": next.manifest,
      [`/data/next/${next.path}`]: next.bytes,
    }));
    const session = await loadQuizSession("pt-BR", "standard", "daily", "/");
    expect(session.config.seed).toBe("kpop-daily-2026-09-25");
  });

  it("reads the enriched manifest of next/ even when the main directory has none", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T04:00:00Z"));
    const main = await dailyArtifacts("2026-09-24");
    const next = await dailyArtifacts("2026-09-25");
    const enriched = { ...next.manifest, schema_version: "kpop-quiz-web-manifest-v3" };
    const fetch = routeFetch({
      "/data/manifest-v2.json": main.manifest,
      [`/data/${main.path}`]: main.bytes,
      "/data/next/manifest-v3.json": enriched,
      [`/data/next/${next.path}`]: next.bytes,
    });
    vi.stubGlobal("fetch", fetch);
    const session = await loadQuizSession("pt-BR", "standard", "daily", "/");
    expect(session.config.seed).toBe("kpop-daily-2026-09-25");
    expect(fetch).not.toHaveBeenCalledWith("/data/next/manifest-v2.json");
  });

  it("falls back to the legacy manifest of next/ when it has no enriched one", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T04:00:00Z"));
    const main = await dailyArtifacts("2026-09-24");
    const next = await dailyArtifacts("2026-09-25");
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": main.manifest,
      [`/data/${main.path}`]: main.bytes,
      "/data/next/manifest-v2.json": next.manifest,
      [`/data/next/${next.path}`]: next.bytes,
    }));
    const session = await loadQuizSession("pt-BR", "standard", "daily", "/");
    expect(session.config.seed).toBe("kpop-daily-2026-09-25");
  });

  it("keeps today's session and ignores next/ for other themes", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T02:00:00Z"));
    const main = await dailyArtifacts("2026-09-24");
    const next = await dailyArtifacts("2026-09-25");
    const fetch = routeFetch({
      "/data/manifest-v2.json": main.manifest,
      [`/data/${main.path}`]: main.bytes,
      "/data/next/manifest-v2.json": next.manifest,
      [`/data/next/${next.path}`]: next.bytes,
    });
    vi.stubGlobal("fetch", fetch);
    const session = await loadQuizSession("pt-BR", "standard", "daily", "/");
    expect(session.config.seed).toBe("kpop-daily-2026-09-24");
    expect(fetch).not.toHaveBeenCalledWith("/data/next/manifest-v2.json");
  });
});

describe("daily quiz session of an earlier day", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("is noted as stale when next/ has no session for today", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T15:00:00Z"));
    const main = await dailyArtifacts("2026-09-24");
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": main.manifest,
      [`/data/${main.path}`]: main.bytes,
    }));
    const session = await loadQuizSession("pt-BR", "standard", "daily", "/");
    expect(session.config.seed).toBe("kpop-daily-2026-09-24");
    expect(staleDailyDate(session)).toBe("2026-09-24");
  });

  it("is today's after midnight when next/ has it", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T04:00:00Z"));
    const main = await dailyArtifacts("2026-09-24");
    const next = await dailyArtifacts("2026-09-25");
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": main.manifest,
      [`/data/${main.path}`]: main.bytes,
      "/data/next/manifest-v2.json": next.manifest,
      [`/data/next/${next.path}`]: next.bytes,
    }));
    const session = await loadQuizSession("pt-BR", "standard", "daily", "/");
    expect(session.config.seed).toBe("kpop-daily-2026-09-25");
    expect(staleDailyDate(session)).toBeUndefined();
  });
});

describe("daily quiz when the main directory has no daily session", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("loads next/ after midnight when the main manifest is absent", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T04:00:00Z"));
    const next = await dailyArtifacts("2026-09-25");
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/manifest-v2.json": next.manifest,
      [`/data/next/${next.path}`]: next.bytes,
    }));
    const session = await loadQuizSession("pt-BR", "standard", "daily", "/");
    expect(session.config.seed).toBe("kpop-daily-2026-09-25");
    expect(staleDailyDate(session)).toBeUndefined();
  });

  it("keeps missing before midnight when next/ is still tomorrow", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T02:00:00Z"));
    const next = await dailyArtifacts("2026-09-25");
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/manifest-v2.json": next.manifest,
      [`/data/next/${next.path}`]: next.bytes,
    }));
    await expect(loadQuizSession("pt-BR", "standard", "daily", "/")).rejects.toEqual(
      new QuizArtifactError("missing"),
    );
  });

  it("keeps missing when next/ is also absent", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T04:00:00Z"));
    vi.stubGlobal("fetch", routeFetch({}));
    await expect(loadQuizSession("pt-BR", "standard", "daily", "/")).rejects.toEqual(
      new QuizArtifactError("missing"),
    );
  });

  it("keeps missing when next/ has an invalid daily session", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T04:00:00Z"));
    const next = await dailyArtifacts("2026-09-25");
    const badManifest = structuredClone(next.manifest);
    badManifest.sessions["daily.pt-BR.standard"].sha256 = "a".repeat(64);
    badManifest.sessions["daily.pt-BR.standard"].path = `session.daily.pt-BR.standard.${"a".repeat(64)}.json`;
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/manifest-v2.json": badManifest,
      [`/data/next/${next.path}`]: next.bytes,
    }));
    await expect(loadQuizSession("pt-BR", "standard", "daily", "/")).rejects.toEqual(
      new QuizArtifactError("missing"),
    );
  });
});

describe("direct origin from baked daily dates", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    setPublishedDailyDatesForTests(null);
  });

  it("opens today's quiz from next/ without downloading yesterday's session", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T04:00:00Z"));
    setPublishedDailyDatesForTests({ main: "2026-09-24", next: "2026-09-25" });
    const main = await dailyArtifacts("2026-09-24");
    const next = await dailyArtifacts("2026-09-25");
    const fetch = routeFetch({
      "/data/manifest-v2.json": main.manifest,
      [`/data/${main.path}`]: main.bytes,
      "/data/next/manifest-v2.json": next.manifest,
      [`/data/next/${next.path}`]: next.bytes,
    });
    vi.stubGlobal("fetch", fetch);
    const session = await loadQuizSession("pt-BR", "standard", "daily", "/");
    expect(session.config.seed).toBe("kpop-daily-2026-09-25");
    const urls = fetch.mock.calls.map(([url]) => url);
    expect(urls).toContain("/data/next/manifest-v2.json");
    expect(urls).toContain(`/data/next/${next.path}`);
    expect(urls).not.toContain(`/data/${main.path}`);
  });

  it("keeps main manifest decades when the preferred origin is next/", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T04:00:00Z"));
    setPublishedDailyDatesForTests({ main: "2026-09-24", next: "2026-09-25" });
    const next = await dailyArtifacts("2026-09-25");
    const template = next.manifest.sessions["daily.pt-BR.standard"]!;
    const decadeSessions: Record<string, typeof template> = {};
    for (const decade of [1990, 2000, 2010, 2020] as const) {
      for (const locale of ["pt-BR", "en"] as const) {
        for (const mode of ["assisted", "standard", "expert"] as const) {
          const key = `decade.${decade}.${locale}.${mode}`;
          decadeSessions[key] = {
            ...template,
            path: `session.${key}.${template.sha256}.json`,
          };
        }
      }
    }
    const mainWithDecades = {
      ...next.manifest,
      sessions: { ...next.manifest.sessions, ...decadeSessions },
    };
    const fetch = routeFetch({
      "/data/manifest-v2.json": mainWithDecades,
      "/data/next/manifest-v2.json": next.manifest,
      [`/data/next/${next.path}`]: next.bytes,
    });
    vi.stubGlobal("fetch", fetch);
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "daily", "/");
    expect(loaded.session.config.seed).toBe("kpop-daily-2026-09-25");
    expect(loaded.availableDecades).toEqual([1990, 2000, 2010, 2020]);
    expect(fetch.mock.calls.map(([url]) => url)).toContain("/data/manifest-v2.json");
  });

  it("loads a board from next/ without fetching yesterday's copy", async () => {
    setPublishedDailyDatesForTests({ main: "2026-09-24", next: "2026-09-25" });
    const fetch = routeFetch({
      "/data/grid.daily.json": { reference_date: "2026-09-24", label: "main" },
      "/data/next/grid.daily.json": { reference_date: "2026-09-25", label: "next" },
    });
    vi.stubGlobal("fetch", fetch);
    class BoardError extends Error {
      constructor(public readonly kind: "missing" | "invalid") {
        super(kind);
      }
    }
    const board = await loadDailyBoard({
      filename: "grid.daily.json",
      guard: isDated,
      ErrorType: BoardError,
      baseUrl: "/",
      today: "2026-09-25",
    });
    expect(board).toMatchObject({ label: "next" });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/data/next/grid.daily.json"]);
  });

  it("skips next/ when baked data/ already holds today", async () => {
    setPublishedDailyDatesForTests({ main: "2026-09-25", next: "2026-09-26" });
    const fetch = routeFetch({
      "/data/grid.daily.json": { reference_date: "2026-09-25", label: "main" },
      "/data/next/grid.daily.json": { reference_date: "2026-09-26", label: "next" },
    });
    vi.stubGlobal("fetch", fetch);
    class BoardError extends Error {
      constructor(public readonly kind: "missing" | "invalid") {
        super(kind);
      }
    }
    const board = await loadDailyBoard({
      filename: "grid.daily.json",
      guard: isDated,
      ErrorType: BoardError,
      baseUrl: "/",
      today: "2026-09-25",
    });
    expect(board).toMatchObject({ label: "main" });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/data/grid.daily.json"]);
  });

  it("falls back when next/ is absent", async () => {
    setPublishedDailyDatesForTests({ main: "2026-09-24", next: "2026-09-25" });
    const fetch = routeFetch({
      "/data/grid.daily.json": { reference_date: "2026-09-24", label: "main" },
    });
    vi.stubGlobal("fetch", fetch);
    class BoardError extends Error {
      constructor(public readonly kind: "missing" | "invalid") {
        super(kind);
      }
    }
    const board = await loadDailyBoard({
      filename: "grid.daily.json",
      guard: isDated,
      ErrorType: BoardError,
      baseUrl: "/",
      today: "2026-09-25",
    });
    expect(board).toMatchObject({ label: "main" });
    expect(staleDailyDate(board)).toBe("2026-09-24");
  });

  it("falls back when next/ is invalid", async () => {
    setPublishedDailyDatesForTests({ main: "2026-09-24", next: "2026-09-25" });
    const fetch = routeFetch({
      "/data/next/grid.daily.json": { label: "no date" },
      "/data/grid.daily.json": { reference_date: "2026-09-24", label: "main" },
    });
    vi.stubGlobal("fetch", fetch);
    class BoardError extends Error {
      constructor(public readonly kind: "missing" | "invalid") {
        super(kind);
      }
    }
    const board = await loadDailyBoard({
      filename: "grid.daily.json",
      guard: isDated,
      ErrorType: BoardError,
      baseUrl: "/",
      today: "2026-09-25",
    });
    expect(board).toMatchObject({ label: "main" });
  });

  it("falls back when next/ has a future date", async () => {
    setPublishedDailyDatesForTests({ main: "2026-09-24", next: "2026-09-25" });
    const fetch = routeFetch({
      "/data/next/grid.daily.json": { reference_date: "2026-09-26", label: "future" },
      "/data/grid.daily.json": { reference_date: "2026-09-24", label: "main" },
    });
    vi.stubGlobal("fetch", fetch);
    class BoardError extends Error {
      constructor(public readonly kind: "missing" | "invalid") {
        super(kind);
      }
    }
    const board = await loadDailyBoard({
      filename: "grid.daily.json",
      guard: isDated,
      ErrorType: BoardError,
      baseUrl: "/",
      today: "2026-09-25",
    });
    expect(board).toMatchObject({ label: "main" });
  });

  it("falls back when the baked dates are older than today", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-26T04:00:00Z"));
    setPublishedDailyDatesForTests({ main: "2026-09-24", next: "2026-09-25" });
    const main = await dailyArtifacts("2026-09-25");
    const next = await dailyArtifacts("2026-09-26");
    const fetch = routeFetch({
      "/data/manifest-v2.json": main.manifest,
      [`/data/${main.path}`]: main.bytes,
      "/data/next/manifest-v2.json": next.manifest,
      [`/data/next/${next.path}`]: next.bytes,
    });
    vi.stubGlobal("fetch", fetch);
    const session = await loadQuizSession("pt-BR", "standard", "daily", "/");
    expect(session.config.seed).toBe("kpop-daily-2026-09-26");
    expect(fetch.mock.calls.map(([url]) => url)).toContain("/data/manifest-v2.json");
    expect(fetch.mock.calls.map(([url]) => url)).toContain("/data/next/manifest-v2.json");
  });

  it("falls back when next/ hash does not match the manifest", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T04:00:00Z"));
    setPublishedDailyDatesForTests({ main: "2026-09-24", next: "2026-09-25" });
    const main = await dailyArtifacts("2026-09-24");
    const next = await dailyArtifacts("2026-09-25");
    const badManifest = structuredClone(next.manifest);
    badManifest.sessions["daily.pt-BR.standard"].sha256 = "a".repeat(64);
    badManifest.sessions["daily.pt-BR.standard"].path = `session.daily.pt-BR.standard.${"a".repeat(64)}.json`;
    const fetch = routeFetch({
      "/data/next/manifest-v2.json": badManifest,
      [`/data/next/${next.path}`]: next.bytes,
      "/data/manifest-v2.json": main.manifest,
      [`/data/${main.path}`]: main.bytes,
    });
    vi.stubGlobal("fetch", fetch);
    const session = await loadQuizSession("pt-BR", "standard", "daily", "/");
    expect(session.config.seed).toBe("kpop-daily-2026-09-24");
    expect(staleDailyDate(session)).toBe("2026-09-24");
  });

  it("keeps the midnight switch: before midnight next/ stays unused", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-25T02:00:00Z"));
    setPublishedDailyDatesForTests({ main: "2026-09-24", next: "2026-09-25" });
    const main = await dailyArtifacts("2026-09-24");
    const next = await dailyArtifacts("2026-09-25");
    const fetch = routeFetch({
      "/data/manifest-v2.json": main.manifest,
      [`/data/${main.path}`]: main.bytes,
      "/data/next/manifest-v2.json": next.manifest,
      [`/data/next/${next.path}`]: next.bytes,
    });
    vi.stubGlobal("fetch", fetch);
    const session = await loadQuizSession("pt-BR", "standard", "daily", "/");
    expect(session.config.seed).toBe("kpop-daily-2026-09-24");
    expect(fetch.mock.calls.map(([url]) => url)).not.toContain("/data/next/manifest-v2.json");
  });
});
