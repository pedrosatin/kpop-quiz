import { cloneSessionManifest } from "../test/session-manifest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadQuizSession, loadQuizSessionWithAvailability, QuizArtifactError } from "./session-loader";
import type { QuizSession } from "../lib/quiz-types";
import ptSession from "../tests/fixtures/session.pt-BR.standard.cfd5c3457b985e8171255a5b4fe7b8328ef25c5f5d9e5a4632f5179120fc1d47.json";
import manifest from "../tests/fixtures/manifest-v2.json";
import { dailyReferenceDate, sha256Hex, staleDailyDate } from "./daily-artifact";
import { setPublishedDailyDatesForTests } from "./published-daily-dates";

/** A site that publishes only manifest-v2.json: the one-version-ago world. */
const legacyWorld = () => vi.fn<(url: string, options?: RequestInit) => Promise<Response>>().mockResolvedValueOnce(new Response(null, { status: 404 }));

function routeFetch(routes: Record<string, Response | (() => Response)>) {
  return vi.fn<(url: string) => Promise<Response>>(async (url: string) => {
    const route = routes[url];
    if (route === undefined) return new Response(null, { status: 404 });
    return typeof route === "function" ? route() : route.clone();
  });
}

async function dailySessionWorld(seed: string, sessionId: string) {
  const session = structuredClone(ptSession) as unknown as QuizSession;
  session.config.seed = seed;
  session.session_id = sessionId;
  const bytes = new TextEncoder().encode(`${JSON.stringify(session)}\n`);
  const sha256 = await sha256Hex(bytes);
  const world = cloneSessionManifest();
  const path = `session.daily.pt-BR.standard.${sha256}.json`;
  world.sessions["daily.pt-BR.standard"] = { path, sha256, session_id: sessionId };
  return { world, path, bytes, seed, sha256 };
}

function withDecade2010(world: ReturnType<typeof cloneSessionManifest>) {
  const sha256 = "f".repeat(64);
  for (const key of [
    "decade.2010.pt-BR.assisted",
    "decade.2010.pt-BR.standard",
    "decade.2010.pt-BR.expert",
    "decade.2010.en.assisted",
    "decade.2010.en.standard",
    "decade.2010.en.expert",
  ]) {
    world.sessions[key] = { path: `session.${key}.${sha256}.json`, sha256, session_id: ptSession.session_id };
  }
  return world;
}

describe("published session loader", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads a validated session below Astro's base path", async () => {
    const fetch = legacyWorld()
      .mockResolvedValueOnce(new Response(JSON.stringify(manifest)))
      .mockResolvedValueOnce(new Response(`${JSON.stringify(ptSession)}\n`));
    vi.stubGlobal("fetch", fetch);
    await expect(loadQuizSession("pt-BR", "standard", "history", "/base")).resolves.toMatchObject({ config: { language: "pt-BR", play_mode: "standard" } });
    expect(fetch).toHaveBeenNthCalledWith(1, "/base/data/manifest-v3.json");
    expect(fetch).toHaveBeenNthCalledWith(2, "/base/data/manifest-v2.json");
    expect(fetch).toHaveBeenNthCalledWith(3, `/base/data/${manifest.sessions["pt-BR.standard"].path}`);
  });

  it("distinguishes a missing artifact", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    await expect(loadQuizSession("en", "standard")).rejects.toEqual(new QuizArtifactError("missing"));
  });

  it("rejects malformed JSON at the browser boundary", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{")));
    await expect(loadQuizSession("en", "standard")).rejects.toEqual(new QuizArtifactError("invalid"));
  });

  it("rejects a session that does not match the manifest", async () => {
    const changed = structuredClone(ptSession);
    changed.dataset_version = "0".repeat(64);
    vi.stubGlobal("fetch", legacyWorld()
      .mockResolvedValueOnce(new Response(JSON.stringify(manifest)))
      .mockResolvedValueOnce(new Response(JSON.stringify(changed))));
    await expect(loadQuizSession("pt-BR", "standard")).rejects.toEqual(new QuizArtifactError("invalid"));
  });

  it.each([
    ["language", (session: typeof ptSession) => { session.config.language = "en"; }],
    ["dataset", (session: typeof ptSession) => { session.dataset_version = "0".repeat(64); }],
    ["session id", (session: typeof ptSession) => { session.session_id = "0".repeat(64); }],
  ])("rejects a session with a mismatched %s", async (_label, change) => {
    const changed = structuredClone(ptSession);
    change(changed);
    const bytes = new TextEncoder().encode(`${JSON.stringify(changed)}\n`);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const changedManifest = cloneSessionManifest();
    changedManifest.sessions["pt-BR.standard"].sha256 = sha256;
    vi.stubGlobal("fetch", legacyWorld()
      .mockResolvedValueOnce(new Response(JSON.stringify(changedManifest)))
      .mockResolvedValueOnce(new Response(bytes)));
    await expect(loadQuizSession("pt-BR", "standard")).rejects.toEqual(new QuizArtifactError("invalid"));
  });

  it("rejects a manifest path that attempts directory traversal", async () => {
    const changedManifest = cloneSessionManifest();
    changedManifest.sessions["en.standard"].path = `../session.en.standard.${changedManifest.sessions["en.standard"].sha256}.json`;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(changedManifest))));
    await expect(loadQuizSession("en", "standard")).rejects.toEqual(new QuizArtifactError("invalid"));
  });

  it("rejects a session whose bytes do not match the declared SHA-256", async () => {
    const changed = structuredClone(ptSession);
    changed.questions[0]!.prompt = "Altered after publication";
    vi.stubGlobal("fetch", legacyWorld()
      .mockResolvedValueOnce(new Response(JSON.stringify(manifest)))
      .mockResolvedValueOnce(new Response(`${JSON.stringify(changed)}\n`)));
    await expect(loadQuizSession("pt-BR", "standard")).rejects.toEqual(new QuizArtifactError("invalid"));
  });

  it("rejects evidence that does not identify its fact", async () => {
    const changed = structuredClone(ptSession);
    Reflect.deleteProperty(changed.questions[0]!.evidence[0]!, "fact_base_id");
    const bytes = new TextEncoder().encode(`${JSON.stringify(changed)}\n`);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const sha256 = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
    const changedManifest = cloneSessionManifest();
    changedManifest.sessions["pt-BR.standard"].sha256 = sha256;
    vi.stubGlobal("fetch", legacyWorld()
      .mockResolvedValueOnce(new Response(JSON.stringify(changedManifest)))
      .mockResolvedValueOnce(new Response(bytes)));
    await expect(loadQuizSession("pt-BR", "standard")).rejects.toEqual(new QuizArtifactError("invalid"));
  });

  it("loads a daily session when theme is daily", async () => {
    const dailyManifest = cloneSessionManifest();
    dailyManifest.sessions["daily.pt-BR.standard"] = structuredClone(dailyManifest.sessions["pt-BR.standard"]);
    dailyManifest.sessions["daily.pt-BR.standard"].path = `session.daily.pt-BR.standard.${dailyManifest.sessions["pt-BR.standard"].sha256}.json`;
    for (const mode of ["assisted", "expert"]) {
      dailyManifest.sessions[`daily.pt-BR.${mode}`] = {
        path: `session.daily.pt-BR.${mode}.${"0".repeat(64)}.json`,
        sha256: "0".repeat(64),
        session_id: "0".repeat(64),
      };
    }
    for (const mode of ["assisted", "standard", "expert"] as const) {
      dailyManifest.sessions[`daily.en.${mode}`] = {
        path: `session.daily.en.${mode}.${"0".repeat(64)}.json`,
        sha256: "0".repeat(64),
        session_id: "0".repeat(64),
      };
    }
    const fetch = legacyWorld()
      .mockResolvedValueOnce(new Response(JSON.stringify(dailyManifest)))
      .mockResolvedValueOnce(new Response(`${JSON.stringify(ptSession)}\n`));
    vi.stubGlobal("fetch", fetch);
    await expect(loadQuizSession("pt-BR", "standard", "daily")).resolves.toMatchObject({ config: { language: "pt-BR", play_mode: "standard" } });
    expect(fetch).toHaveBeenNthCalledWith(3, `/data/${dailyManifest.sessions["daily.pt-BR.standard"].path}`);
  });

  it("loads the unfiltered session when the requested decade is absent", async () => {
    const fetch = legacyWorld()
      .mockResolvedValueOnce(new Response(JSON.stringify(manifest)))
      .mockResolvedValueOnce(new Response(`${JSON.stringify(ptSession)}\n`));
    vi.stubGlobal("fetch", fetch);
    await expect(loadQuizSession("pt-BR", "standard", "history", "/data-root", [2010])).resolves.toMatchObject({
      config: { language: "pt-BR", play_mode: "standard" },
    });
    expect(fetch).toHaveBeenNthCalledWith(3, `/data-root/data/${manifest.sessions["pt-BR.standard"].path}`);
  });

  it("continues combining after an index contains only duplicate questions", async () => {
    const combinedManifest = cloneSessionManifest();
    const artifacts = new Map<string, string>();
    for (const decade of [1990, 2010]) {
      const session = structuredClone(ptSession) as unknown as QuizSession;
      session.config.decade = decade;
      session.session_id = decade.toString().padStart(64, "0");
      session.questions.forEach((question, index) => {
        question.id = `${decade}${index}`.padStart(64, "0");
        question.decades = [decade];
        question.semantic_id = `${decade}${index}`.padStart(64, "0");
      });
      if (decade === 2010) {
        // Both index-1 questions overlap an index-0 question from the other
        // session. Index 2 onward still contains unique questions.
        session.questions[1]!.semantic_id = "19900".padStart(64, "0");
      } else {
        session.questions[1]!.semantic_id = "20100".padStart(64, "0");
      }
      const bytes = `${JSON.stringify(session)}\n`;
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(bytes));
      const sha = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
      const key = `decade.${decade}.pt-BR.standard`;
      const path = `session.${key}.${sha}.json`;
      combinedManifest.sessions[key] = { path, sha256: sha, session_id: session.session_id };
      artifacts.set(`/data/${path}`, bytes);
    }
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (input: string) => input.endsWith("manifest-v3.json")
      ? new Response(null, { status: 404 })
      : input.endsWith("manifest-v2.json")
        ? new Response(JSON.stringify(combinedManifest))
        : new Response(artifacts.get(input)));
    vi.stubGlobal("fetch", fetch);

    const first = await loadQuizSessionWithAvailability("pt-BR", "standard", "history", undefined, [2010, 1990, 1990]);
    const second = await loadQuizSessionWithAvailability("pt-BR", "standard", "history", undefined, [1990, 2010]);

    expect(first.decades).toEqual([1990, 2010]);
    expect(first.session.questions).toHaveLength(10);
    expect(new Set(first.session.questions.map(({ id }) => id)).size).toBe(10);
    expect(new Set(first.session.questions.map(({ semantic_id }) => semantic_id)).size).toBe(10);
    expect(first.session.questions.some(({ id }) => id === "19902".padStart(64, "0"))).toBe(true);
    expect(first.session.questions.some(({ id }) => id === "20102".padStart(64, "0"))).toBe(true);
    expect(first.session.session_id).toBe(second.session.session_id);
    expect(first.session.config).toMatchObject({
      language: "pt-BR",
      play_mode: "standard",
      decade: null,
      group_id: null,
      timer_seconds: null,
    });
    expect(first.session.config.seed).toBe(first.session.session_id);
    const identity = JSON.stringify({
      dataset_version: first.session.dataset_version,
      decades: [1990, 2010],
      source_sessions: ["1990".padStart(64, "0"), "2010".padStart(64, "0")],
      question_ids: first.session.questions.map(({ id }) => id),
    });
    expect(first.session.session_id).toBe(await sha256Hex(new TextEncoder().encode(identity)));
  });

  it("reports a missing session artifact when the manifest is fine", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(manifest)),
    }));
    await expect(loadQuizSession("pt-BR", "standard")).rejects.toEqual(new QuizArtifactError("missing"));
  });

  it("rejects a session artifact that answers with a server error", async () => {
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(manifest)),
      [`/data/${manifest.sessions["pt-BR.standard"].path}`]: new Response(`${JSON.stringify(ptSession)}\n`, { status: 500 }),
    }));
    await expect(loadQuizSession("pt-BR", "standard")).rejects.toEqual(new QuizArtifactError("invalid"));
  });

  it("wraps a session body that is not JSON even when its hash matches", async () => {
    const bytes = new TextEncoder().encode("not-json\n");
    const sha256 = await sha256Hex(bytes);
    const world = cloneSessionManifest();
    world.sessions["pt-BR.standard"] = {
      path: `session.pt-BR.standard.${sha256}.json`,
      sha256,
      session_id: ptSession.session_id,
    };
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(world)),
      [`/data/${world.sessions["pt-BR.standard"].path}`]: new Response(bytes),
    }));
    await expect(loadQuizSession("pt-BR", "standard")).rejects.toEqual(new QuizArtifactError("invalid"));
  });

  it("wraps a session payload that breaks its own schema even when its hash matches", async () => {
    const session = structuredClone(ptSession) as unknown as QuizSession;
    Reflect.deleteProperty(session.questions[0]!, "prompt");
    const bytes = new TextEncoder().encode(`${JSON.stringify(session)}\n`);
    const sha256 = await sha256Hex(bytes);
    const world = cloneSessionManifest();
    world.sessions["pt-BR.standard"] = {
      path: `session.pt-BR.standard.${sha256}.json`,
      sha256,
      session_id: session.session_id,
    };
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(world)),
      [`/data/${world.sessions["pt-BR.standard"].path}`]: new Response(bytes),
    }));
    await expect(loadQuizSession("pt-BR", "standard")).rejects.toEqual(new QuizArtifactError("invalid"));
  });

  it.each([
    ["language", "en.standard", { locale: "en" as const, playMode: "standard" as const, decades: [] as const }, () => {}],
    ["play mode", "pt-BR.expert", { locale: "pt-BR" as const, playMode: "expert" as const, decades: [] as const }, () => {}],
    ["decade", "decade.2010.pt-BR.standard", { locale: "pt-BR" as const, playMode: "standard" as const, decades: [2010] as const }, () => {}],
    ["dataset version", "pt-BR.standard", { locale: "pt-BR" as const, playMode: "standard" as const, decades: [] as const },
      (world: ReturnType<typeof cloneSessionManifest>) => { world.dataset_version = "1".repeat(64); }],
    ["session id", "pt-BR.standard", { locale: "pt-BR" as const, playMode: "standard" as const, decades: [] as const },
      (world: ReturnType<typeof cloneSessionManifest>) => { world.sessions["pt-BR.standard"].session_id = "2".repeat(64); }],
  ])("rejects a session whose %s does not match the request", async (_label, key, request, adjust) => {
    const bytes = new TextEncoder().encode(`${JSON.stringify(ptSession)}\n`);
    const sha256 = await sha256Hex(bytes);
    const world = cloneSessionManifest();
    world.sessions[key] = { path: `session.${key}.${sha256}.json`, sha256, session_id: ptSession.session_id };
    adjust(world);
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(world)),
      [`/data/${world.sessions[key].path}`]: new Response(bytes),
    }));
    await expect(
      loadQuizSessionWithAvailability(request.locale, request.playMode, "history", undefined, request.decades),
    ).rejects.toEqual(new QuizArtifactError("invalid"));
  });

  it("never reads a daily date out of a wrapped or padded seed", async () => {
    const yesterday = dailyReferenceDate(new Date(Date.now() - 86_400_000));
    for (const seed of [`kpop-daily-${yesterday}-junk`, `junk-kpop-daily-${yesterday}`]) {
      const daily = await dailySessionWorld(seed, "a".repeat(64));
      const fetch = routeFetch({
        "/data/manifest-v2.json": new Response(JSON.stringify(daily.world)),
        [`/data/${daily.path}`]: new Response(daily.bytes),
      });
      vi.stubGlobal("fetch", fetch);
      const loaded = await loadQuizSession("pt-BR", "standard", "daily");
      expect(loaded.config.seed).toBe(seed);
      expect(staleDailyDate(loaded)).toBeUndefined();
      expect(fetch.mock.calls.map(([url]) => url).join(" ")).not.toContain("/data/next/");
    }
  });

  it.each([
    ["a fresher copy", (today: string, _yesterday: string) => `kpop-daily-${today}`, false],
    ["a same-day copy", (_today: string, yesterday: string) => `kpop-daily-${yesterday}`, true],
    ["a future copy", (_today: string, _yesterday: string) => `kpop-daily-${dailyReferenceDate(new Date(Date.now() + 86_400_000))}`, true],
  ])("serves the main daily session over %s in next/", async (_label, nextSeed, keepMain) => {
    const today = dailyReferenceDate();
    const yesterday = dailyReferenceDate(new Date(Date.now() - 86_400_000));
    const main = await dailySessionWorld(`kpop-daily-${yesterday}`, "a".repeat(64));
    const next = await dailySessionWorld(nextSeed(today, yesterday), "b".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(main.world)),
      [`/data/${main.path}`]: new Response(main.bytes),
      "/data/next/manifest-v2.json": new Response(JSON.stringify(next.world)),
      [`/data/next/${next.path}`]: new Response(next.bytes),
    }));
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "daily");
    expect(loaded.session.session_id).toBe(keepMain ? "a".repeat(64) : "b".repeat(64));
    expect(loaded.decades).toEqual([]);
  });

  it("serves today's daily session from next/ when the main manifest is missing", async () => {
    const today = dailyReferenceDate();
    const next = await dailySessionWorld(`kpop-daily-${today}`, "b".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/manifest-v2.json": new Response(JSON.stringify(next.world)),
      [`/data/next/${next.path}`]: new Response(next.bytes),
    }));
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "daily");
    expect(loaded.session.config.seed).toBe(next.seed);
    expect(loaded.availableDecades).toEqual([]);
    expect(loaded.decades).toEqual([]);
  });

  it("serves today's daily session from next/ when the manifest omits the daily key", async () => {
    const today = dailyReferenceDate();
    const world = withDecade2010(cloneSessionManifest());
    Reflect.deleteProperty(world.sessions, "daily.pt-BR.standard");
    const next = await dailySessionWorld(`kpop-daily-${today}`, "b".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(world)),
      "/data/next/manifest-v2.json": new Response(JSON.stringify(next.world)),
      [`/data/next/${next.path}`]: new Response(next.bytes),
    }));
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "daily");
    expect(loaded.session.config.seed).toBe(next.seed);
    expect(loaded.availableDecades).toEqual([2010]);
    expect(loaded.decades).toEqual([]);
  });

  it("reports the daily session as missing when next/ has no copy either", async () => {
    const world = cloneSessionManifest();
    Reflect.deleteProperty(world.sessions, "daily.pt-BR.standard");
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(world)),
    }));
    await expect(loadQuizSessionWithAvailability("pt-BR", "standard", "daily"))
      .rejects.toMatchObject({ kind: "missing" });
  });

  it("does not borrow the daily session from next/ for a history round whose session is missing", async () => {
    const today = dailyReferenceDate();
    const world = cloneSessionManifest();
    Reflect.deleteProperty(world.sessions, "pt-BR.standard");
    const next = await dailySessionWorld(`kpop-daily-${today}`, "b".repeat(64));
    next.world.sessions["pt-BR.standard"] = {
      path: `session.pt-BR.standard.${next.sha256}.json`,
      sha256: next.sha256,
      session_id: "b".repeat(64),
    };
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(world)),
      "/data/next/manifest-v2.json": new Response(JSON.stringify(next.world)),
      [`/data/next/${next.world.sessions["pt-BR.standard"].path}`]: new Response(next.bytes),
    }));
    await expect(loadQuizSessionWithAvailability("pt-BR", "standard", "history"))
      .rejects.toMatchObject({ kind: "missing" });
  });

  it("serves today's daily session from next/ when the main copy of the session is gone", async () => {
    const today = dailyReferenceDate();
    const main = await dailySessionWorld(`kpop-daily-${today}`, "a".repeat(64));
    withDecade2010(main.world);
    const next = await dailySessionWorld(`kpop-daily-${today}`, "b".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(main.world)),
      "/data/next/manifest-v2.json": new Response(JSON.stringify(next.world)),
      [`/data/next/${next.path}`]: new Response(next.bytes),
    }));
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "daily");
    expect(loaded.session.config.seed).toBe(next.seed);
    expect(loaded.availableDecades).toEqual([2010]);
    expect(loaded.decades).toEqual([]);
  });

  it("reports the daily session as missing when its main copy is gone and next/ has none", async () => {
    const main = await dailySessionWorld(`kpop-daily-${dailyReferenceDate()}`, "a".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(main.world)),
    }));
    await expect(loadQuizSessionWithAvailability("pt-BR", "standard", "daily"))
      .rejects.toMatchObject({ kind: "missing" });
  });

  it("does not borrow the next/ daily session when the main one is broken", async () => {
    const today = dailyReferenceDate();
    const main = await dailySessionWorld(`kpop-daily-${today}`, "a".repeat(64));
    const next = await dailySessionWorld(`kpop-daily-${today}`, "b".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(main.world)),
      [`/data/${main.path}`]: new Response(new TextEncoder().encode(`${JSON.stringify(ptSession)}\n`)),
      "/data/next/manifest-v2.json": new Response(JSON.stringify(next.world)),
      [`/data/next/${next.path}`]: new Response(next.bytes),
    }));
    await expect(loadQuizSessionWithAvailability("pt-BR", "standard", "daily"))
      .rejects.toMatchObject({ kind: "invalid" });

    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(main.world)),
      [`/data/${main.path}`]: () => {
        throw new TypeError("network");
      },
      "/data/next/manifest-v2.json": new Response(JSON.stringify(next.world)),
      [`/data/next/${next.path}`]: new Response(next.bytes),
    }));
    await expect(loadQuizSessionWithAvailability("pt-BR", "standard", "daily")).rejects.toThrow(TypeError);
  });

  it("does not borrow the next/ daily session for a history round whose session is broken", async () => {
    const today = dailyReferenceDate();
    const next = await dailySessionWorld(`kpop-daily-${today}`, "b".repeat(64));
    next.world.sessions["pt-BR.standard"] = {
      path: `session.pt-BR.standard.${next.sha256}.json`,
      sha256: next.sha256,
      session_id: "b".repeat(64),
    };
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(manifest)),
      "/data/next/manifest-v2.json": new Response(JSON.stringify(next.world)),
      [`/data/next/${next.world.sessions["pt-BR.standard"].path}`]: new Response(next.bytes),
    }));
    await expect(loadQuizSessionWithAvailability("pt-BR", "standard", "history"))
      .rejects.toMatchObject({ kind: "missing" });
  });

  it("reports the daily session as missing when next/ only has an undated copy", async () => {
    const next = await dailySessionWorld("web-launch-v1", "b".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/manifest-v2.json": new Response(JSON.stringify(next.world)),
      [`/data/next/${next.path}`]: new Response(next.bytes),
    }));
    await expect(loadQuizSessionWithAvailability("pt-BR", "standard", "daily"))
      .rejects.toMatchObject({ kind: "missing" });
  });

  it("serves a single decade session under its own identity", async () => {
    const session = structuredClone(ptSession) as unknown as QuizSession;
    session.config.decade = 2010;
    session.questions.forEach((question) => {
      question.decades = [2010];
    });
    const bytes = new TextEncoder().encode(`${JSON.stringify(session)}\n`);
    const sha256 = await sha256Hex(bytes);
    const world = cloneSessionManifest();
    const key = "decade.2010.pt-BR.standard";
    world.sessions[key] = { path: `session.${key}.${sha256}.json`, sha256, session_id: session.session_id };
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(world)),
      [`/data/${world.sessions[key].path}`]: new Response(bytes),
    }));
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "history", undefined, [2010]);
    expect(loaded.session.session_id).toBe(session.session_id);
    expect(loaded.session.config.decade).toBe(2010);
    expect(loaded.decades).toEqual([2010]);
  });

  it("does not repeat a question that two decade sessions share", async () => {
    const world = cloneSessionManifest();
    const artifacts = new Map<string, string>();
    for (const decade of [1990, 2010]) {
      const session = structuredClone(ptSession) as unknown as QuizSession;
      session.config.decade = decade;
      session.session_id = decade.toString().padStart(64, "0");
      session.questions.forEach((question, index) => {
        question.id = `${decade}${index}`.padStart(64, "0");
        question.semantic_id = `${decade}${index}`.padStart(64, "0");
        question.decades = [decade];
      });
      if (decade === 2010) session.questions[3]!.id = "19903".padStart(64, "0");
      const bytes = `${JSON.stringify(session)}\n`;
      const sha = await sha256Hex(new TextEncoder().encode(bytes));
      const key = `decade.${decade}.pt-BR.standard`;
      const path = `session.${key}.${sha}.json`;
      world.sessions[key] = { path, sha256: sha, session_id: session.session_id };
      artifacts.set(`/data/${path}`, bytes);
    }
    const fetch = vi.fn<(url: string) => Promise<Response>>(async (url: string) =>
      url.endsWith("manifest-v3.json")
        ? new Response(null, { status: 404 })
        : url.endsWith("manifest-v2.json")
          ? new Response(JSON.stringify(world))
          : new Response(artifacts.get(url)));
    vi.stubGlobal("fetch", fetch);
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "history", undefined, [1990, 2010]);
    expect(loaded.session.questions).toHaveLength(10);
    expect(new Set(loaded.session.questions.map(({ id }) => id)).size).toBe(10);
    expect(loaded.session.questions.filter(({ id }) => id === "19903".padStart(64, "0"))).toHaveLength(1);
  });

  it("does not borrow the next/ daily session for another theme", async () => {
    const today = dailyReferenceDate();
    const next = await dailySessionWorld(`kpop-daily-${today}`, "b".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/manifest-v2.json": new Response(JSON.stringify(next.world)),
      [`/data/next/${next.path}`]: new Response(next.bytes),
    }));
    await expect(loadQuizSessionWithAvailability("pt-BR", "standard", "history"))
      .rejects.toMatchObject({ kind: "missing" });
  });

  it("does not borrow the next/ daily session when the main manifest is broken", async () => {
    const today = dailyReferenceDate();
    const next = await dailySessionWorld(`kpop-daily-${today}`, "b".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response("not-json"),
      "/data/next/manifest-v2.json": new Response(JSON.stringify(next.world)),
      [`/data/next/${next.path}`]: new Response(next.bytes),
    }));
    await expect(loadQuizSessionWithAvailability("pt-BR", "standard", "daily"))
      .rejects.toMatchObject({ kind: "invalid" });
  });
});

describe("direct origin from baked daily dates", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setPublishedDailyDatesForTests(null);
  });

  it("serves the baked daily session and no decade selection", async () => {
    const today = dailyReferenceDate();
    const baked = await dailySessionWorld(`kpop-daily-${today}`, "a".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(baked.world)),
      [`/data/${baked.path}`]: new Response(baked.bytes),
    }));
    setPublishedDailyDatesForTests({ main: today, next: null });
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "daily");
    expect(loaded.session.config.seed).toBe(baked.seed);
    expect(loaded.decades).toEqual([]);
  });

  it("keeps the baked daily origin off a history round", async () => {
    const today = dailyReferenceDate();
    const baked = await dailySessionWorld(`kpop-daily-${today}`, "a".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(baked.world)),
      [`/data/${baked.path}`]: new Response(baked.bytes),
      [`/data/${manifest.sessions["pt-BR.standard"].path}`]: new Response(`${JSON.stringify(ptSession)}\n`),
    }));
    setPublishedDailyDatesForTests({ main: today, next: null });
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "history");
    expect(loaded.session.config.seed).toBe(ptSession.config.seed);
  });

  it("keeps the baked daily origin off a daily round with a decade selection", async () => {
    const today = dailyReferenceDate();
    const decadeSession = structuredClone(ptSession) as unknown as QuizSession;
    decadeSession.config.decade = 2010;
    decadeSession.questions.forEach((question) => {
      question.decades = [2010];
    });
    const decadeBytes = new TextEncoder().encode(`${JSON.stringify(decadeSession)}\n`);
    const decadeSha = await sha256Hex(decadeBytes);
    const baked = await dailySessionWorld(`kpop-daily-${today}`, "a".repeat(64));
    baked.world.sessions["decade.2010.pt-BR.standard"] = {
      path: `session.decade.2010.pt-BR.standard.${decadeSha}.json`,
      sha256: decadeSha,
      session_id: decadeSession.session_id,
    };
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(baked.world)),
      [`/data/${baked.world.sessions["decade.2010.pt-BR.standard"].path}`]: new Response(decadeBytes),
      [`/data/${baked.path}`]: new Response(baked.bytes),
    }));
    setPublishedDailyDatesForTests({ main: today, next: null });
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "daily", undefined, [2010]);
    expect(loaded.session.config.decade).toBe(2010);
    expect(loaded.decades).toEqual([2010]);
  });

  it("still checks next/ when the baked session turns out to be yesterday's", async () => {
    const today = dailyReferenceDate();
    const yesterday = dailyReferenceDate(new Date(Date.now() - 86_400_000));
    const stale = await dailySessionWorld(`kpop-daily-${yesterday}`, "a".repeat(64));
    const fresh = await dailySessionWorld(`kpop-daily-${today}`, "b".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/manifest-v2.json": new Response(JSON.stringify(stale.world)),
      [`/data/${stale.path}`]: new Response(stale.bytes),
      "/data/next/manifest-v2.json": new Response(JSON.stringify(fresh.world)),
      [`/data/next/${fresh.path}`]: new Response(fresh.bytes),
    }));
    setPublishedDailyDatesForTests({ main: today, next: null });
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "daily");
    expect(loaded.session.config.seed).toBe(fresh.seed);
  });

  it("keeps serving from next/ when the main manifest is unreachable", async () => {
    const today = dailyReferenceDate();
    const baked = await dailySessionWorld(`kpop-daily-${today}`, "b".repeat(64));
    vi.stubGlobal("fetch", routeFetch({
      "/data/next/manifest-v2.json": new Response(JSON.stringify(baked.world)),
      [`/data/next/${baked.path}`]: new Response(baked.bytes),
      "/data/manifest-v2.json": () => {
        throw new TypeError("network");
      },
    }));
    setPublishedDailyDatesForTests({ main: null, next: today });
    const loaded = await loadQuizSessionWithAvailability("pt-BR", "standard", "daily");
    expect(loaded.session.config.seed).toBe(baked.seed);
    expect(loaded.availableDecades).toEqual([]);
  });
});
