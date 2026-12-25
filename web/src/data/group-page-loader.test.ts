import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { isQuizSession } from "../lib/quiz-types";
import { isWordSearchPuzzle } from "../lib/word-search-types";
import {
  GroupPageArtifactError,
  loadGroupQuizSession,
  loadGroupWordSearch,
} from "./group-page-loader";

const PUBLIC = join(__dirname, "..", "..", "public");
const SKZ = join(PUBLIC, "data", "group-pages", "stray-kids");

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("group page artifacts", () => {
  it("ships a 10-question Stray Kids session in both locales", () => {
    for (const locale of ["pt-BR", "en"] as const) {
      const payload = JSON.parse(readFileSync(join(SKZ, `session.${locale}.json`), "utf-8"));
      expect(isQuizSession(payload)).toBe(true);
      expect(payload.config.group_id).toBe("Q46134670");
      expect(payload.questions).toHaveLength(10);
    }
  });

  it("ships a word search with at least six current members", () => {
    const payload = JSON.parse(readFileSync(join(SKZ, "word-search.json"), "utf-8"));
    expect(isWordSearchPuzzle(payload)).toBe(true);
    expect(payload.words.length).toBeGreaterThanOrEqual(6);
    expect(payload.words.some((word: { word: string }) => word.word === "HANJISUNG")).toBe(true);
    expect(payload.words.every((word: { word: string }) => word.word !== "IN")).toBe(true);
  });
});

describe("group page loader", () => {
  it("loads the published session for a slug", async () => {
    const body = readFileSync(join(SKZ, "session.pt-BR.json"), "utf-8");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body, { status: 200, headers: { "Content-Type": "application/json" } })),
    );
    const session = await loadGroupQuizSession("stray-kids", "pt-BR", "/");
    expect(session.questions).toHaveLength(10);
    expect(session.config.group_id).toBe("Q46134670");
  });

  it("loads the published word search for a slug", async () => {
    const body = readFileSync(join(SKZ, "word-search.json"), "utf-8");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body, { status: 200, headers: { "Content-Type": "application/json" } })),
    );
    const puzzle = await loadGroupWordSearch("stray-kids", "/");
    expect(puzzle.words.length).toBeGreaterThanOrEqual(6);
  });

  it("reports missing artifacts", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    await expect(loadGroupWordSearch("stray-kids", "/")).rejects.toBeInstanceOf(GroupPageArtifactError);
  });

  it("tells a missing page apart from a broken one", async () => {
    const body = readFileSync(join(SKZ, "word-search.json"), "utf-8");
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 404 })));
    await expect(loadGroupWordSearch("stray-kids", "/")).rejects.toMatchObject({ kind: "missing" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 500 })));
    await expect(loadGroupWordSearch("stray-kids", "/")).rejects.toMatchObject({ kind: "invalid" });
  });

  it("reports invalid when the network fails or the body is not JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("network");
    }));
    await expect(loadGroupQuizSession("stray-kids", "pt-BR", "/")).rejects.toMatchObject({ kind: "invalid" });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("not-json", { status: 200 })));
    await expect(loadGroupQuizSession("stray-kids", "pt-BR", "/")).rejects.toMatchObject({ kind: "invalid" });
  });

  it("rejects a payload that is not a quiz session or carries no group id", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    await expect(loadGroupQuizSession("stray-kids", "pt-BR", "/")).rejects.toMatchObject({ kind: "invalid" });
    const session = JSON.parse(readFileSync(join(SKZ, "session.pt-BR.json"), "utf-8"));
    session.config.group_id = null;
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(session), { status: 200 })));
    await expect(loadGroupQuizSession("stray-kids", "pt-BR", "/")).rejects.toMatchObject({ kind: "invalid" });
  });

  it("rejects a payload that is not a word search", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 })));
    await expect(loadGroupWordSearch("stray-kids", "/")).rejects.toMatchObject({ kind: "invalid" });
  });

  it("requests each artifact under the group's data path", async () => {
    const wordSearch = vi.fn<() => Promise<Response>>(async () => new Response(readFileSync(join(SKZ, "word-search.json"), "utf-8"), { status: 200 }));
    vi.stubGlobal("fetch", wordSearch);
    await loadGroupWordSearch("stray-kids");
    const session = vi.fn<() => Promise<Response>>(async () => new Response(readFileSync(join(SKZ, "session.en.json"), "utf-8"), { status: 200 }));
    vi.stubGlobal("fetch", session);
    await loadGroupQuizSession("stray-kids", "en");
    expect(wordSearch).toHaveBeenCalledWith("/data/group-pages/stray-kids/word-search.json");
    expect(session).toHaveBeenCalledWith("/data/group-pages/stray-kids/session.en.json");
  });
});
