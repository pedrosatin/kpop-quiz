import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchShared } from "./shared-fetch";

afterEach(() => vi.unstubAllGlobals());

describe("fetchShared", () => {
  it("shares one request between callers while it is in flight, each with its own body", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fetch = vi.fn(async (_url: string) => {
      await gate;
      return new Response(JSON.stringify({ ok: 1 }));
    });
    vi.stubGlobal("fetch", fetch);

    const first = fetchShared("/data/daily-set.json");
    const second = fetchShared("/data/daily-set.json");
    const other = fetchShared("/data/next/daily-set.json");
    release();

    expect(await (await first).json()).toEqual({ ok: 1 });
    expect(await (await second).json()).toEqual({ ok: 1 });
    await other;
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(["/data/daily-set.json", "/data/next/daily-set.json"]);
  });

  it("fetches again after the request settles, so a retry or a new day reads fresh data", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 404 }));
    vi.stubGlobal("fetch", fetch);

    expect((await fetchShared("/data/daily-set.json")).status).toBe(404);
    expect((await fetchShared("/data/daily-set.json")).status).toBe(404);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("lets every caller see a network error, then tries again", async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError("offline")).mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetch);

    const first = fetchShared("/data/daily-set.json");
    const second = fetchShared("/data/daily-set.json");
    await expect(first).rejects.toThrow("offline");
    await expect(second).rejects.toThrow("offline");
    expect((await fetchShared("/data/daily-set.json")).ok).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
