import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchShared } from "./shared-fetch";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("fetchShared", () => {
  it("shares one request between callers while it is in flight, each with its own body", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (_url: string) => {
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

  it("keeps a good answer for a minute, so an island that hydrates later reads it too", async () => {
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetch);

    await (await fetchShared("/data/daily-set.json")).json();
    await (await fetchShared("/data/daily-set.json")).json();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("asks again a minute after a good answer, so a file published later reaches an open tab", async () => {
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    vi.useFakeTimers({ toFake: ["Date"] });

    vi.setSystemTime(new Date("2026-12-05T20:00:00.000Z"));
    await fetchShared("/data/daily-set.json");
    vi.setSystemTime(new Date("2026-12-05T20:00:30.000Z"));
    await fetchShared("/data/daily-set.json");
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.setSystemTime(new Date("2026-12-05T20:01:01.000Z"));
    await fetchShared("/data/daily-set.json");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("asks again on a new day", async () => {
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetch);
    vi.useFakeTimers({ toFake: ["Date"] });

    vi.setSystemTime(new Date("2026-12-05T20:00:00.000Z"));
    await fetchShared("/data/daily-set.json");
    vi.setSystemTime(new Date("2026-12-06T04:00:00.000Z"));
    await fetchShared("/data/daily-set.json");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("asks again after a missing file or a network error", async () => {
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockRejectedValueOnce(new TypeError("offline"))
      .mockResolvedValue(new Response("{}"));
    vi.stubGlobal("fetch", fetch);

    expect((await fetchShared("/data/daily-set.json")).status).toBe(404);
    await expect(fetchShared("/data/daily-set.json")).rejects.toThrow("offline");
    expect((await fetchShared("/data/daily-set.json")).ok).toBe(true);
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
