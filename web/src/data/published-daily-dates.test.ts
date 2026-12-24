import { afterEach, describe, expect, it } from "vitest";
import {
  datesFromModuleMaps,
  preferredDailyOrigin,
  setPublishedDailyDatesForTests,
} from "./published-daily-dates";

describe("preferredDailyOrigin", () => {
  afterEach(() => setPublishedDailyDatesForTests(null));

  it("picks next/ when its baked date is today", () => {
    setPublishedDailyDatesForTests({ main: "2026-09-24", next: "2026-09-25" });
    expect(preferredDailyOrigin("2026-09-25")).toBe("next");
  });

  it("picks data/ when its baked date is today", () => {
    setPublishedDailyDatesForTests({ main: "2026-09-25", next: "2026-09-26" });
    expect(preferredDailyOrigin("2026-09-25")).toBe("main");
  });

  it("returns null when baked dates are older than today", () => {
    setPublishedDailyDatesForTests({ main: "2026-09-23", next: "2026-09-24" });
    expect(preferredDailyOrigin("2026-09-25")).toBeNull();
  });

  it("returns null when next is still tomorrow", () => {
    setPublishedDailyDatesForTests({ main: "2026-09-24", next: "2026-09-26" });
    expect(preferredDailyOrigin("2026-09-25")).toBeNull();
  });

  it("treats a missing next/ module map as unknown dates, not a build error", () => {
    expect(datesFromModuleMaps(
      { "/data/daily-set.json": { reference_date: "2026-09-25" } },
      {},
    )).toEqual({ main: "2026-09-25", next: null });
    expect(preferredDailyOrigin("2026-09-25", { main: "2026-09-25", next: null })).toBe("main");
    expect(preferredDailyOrigin("2026-09-25", { main: null, next: null })).toBeNull();
  });
});
