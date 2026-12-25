import { afterEach, describe, expect, it, vi } from "vitest";

import { tryPreferredDailyLoad } from "./daily-artifact";
import { loadQuizSessionWithAvailability } from "./session-loader";

vi.mock("./published-daily-dates", () => {
  throw new TypeError("Failed to fetch dynamically imported module");
});

const cancelledLoad = () => Promise.reject(new DOMException("cancelada", "AbortError"));

afterEach(() => vi.unstubAllGlobals());

describe("queda do atalho do dia", () => {
  it("sem o módulo das datas, o Quiz ainda pede o manifesto principal", async () => {
    const requested: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      requested.push(url);
      return Promise.resolve(new Response("", { status: 404 }));
    });
    await expect(loadQuizSessionWithAvailability("pt-BR", "standard", "daily", "/")).rejects.toMatchObject({
      kind: "missing",
    });
    expect(requested[0]).toMatch(/^\/data\/[^/]+\.json/);
  });

  it("repassa o cancelamento em vez de começar outra carga", async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(tryPreferredDailyLoad(cancelledLoad, controller.signal)).rejects.toThrow("cancelada");
    await expect(tryPreferredDailyLoad(cancelledLoad)).resolves.toBeNull();
  });
});
