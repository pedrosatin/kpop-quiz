import { afterEach, describe, expect, it, vi } from "vitest";

import { loadQuizSessionWithAvailability } from "./session-loader";

vi.mock("./published-daily-dates", () => ({
  preferredDailyOrigin: () => "next",
  dailyOriginPrefix: () => "next/",
  preferredDailyPath: () => null,
}));

afterEach(() => vi.unstubAllGlobals());

const HASH = "a".repeat(64);
const manifest = {
  schema_version: "kpop-quiz-web-manifest-v3",
  dataset_version: HASH,
  sessions: {
    "daily.pt-BR.standard": {
      path: `session.daily.pt-BR.standard.${HASH}.json`,
      sha256: HASH,
      session_id: HASH,
    },
  },
};

describe("quiz of the day published ahead", () => {
  it("asks for the main manifest without waiting for the session", async () => {
    const requested: string[] = [];
    vi.stubGlobal("fetch", (url: string) => {
      requested.push(url);
      if (url === "/data/next/manifest-v3.json") return Promise.resolve(new Response(JSON.stringify(manifest)));
      return new Promise<Response>(() => {});
    });
    void loadQuizSessionWithAvailability("pt-BR", "standard", "daily", "/");
    await vi.waitFor(() => expect(requested).toContain("/data/manifest-v3.json"));
  });
});
