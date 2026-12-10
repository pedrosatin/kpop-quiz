import { describe, expect, it } from "vitest";
import { actionBarTone, barTone } from "./StrandsBarMessage";
import type { TrailCheck } from "./types";

describe("barTone", () => {
  it("marks a find green and a miss red", () => {
    expect(barTone({ kind: "found", wordKey: "w", isSpangram: false, n: 1 })).toBe(" is-correct");
    expect(barTone({ kind: "miss", letters: "ABC", n: 2 })).toBe(" is-incorrect");
  });

  it("stays neutral for repeat, too-short, cancelled and empty", () => {
    expect(barTone({ kind: "repeat", wordKey: "w", isSpangram: false, n: 3 })).toBe("");
    expect(barTone({ kind: "too-short", n: 4 })).toBe("");
    expect(barTone({ kind: "cancelled", n: 5 })).toBe("");
    expect(barTone(null)).toBe("");
  });
});

describe("actionBarTone", () => {
  const found: TrailCheck = { kind: "found", wordKey: "w", isSpangram: false, n: 1 };
  const miss: TrailCheck = { kind: "miss", letters: "AB", n: 2 };

  it("stays neutral once the round ends, whatever the last verdict", () => {
    expect(actionBarTone(true, found, false)).toBe("");
    expect(actionBarTone(true, miss, true)).toBe("");
    expect(actionBarTone(true, null, false)).toBe("");
  });

  it("stays neutral while a trail is under way", () => {
    expect(actionBarTone(false, found, true)).toBe("");
  });

  it("takes the tone of the last verdict otherwise", () => {
    expect(actionBarTone(false, found, false)).toBe(" is-correct");
    expect(actionBarTone(false, miss, false)).toBe(" is-incorrect");
    expect(actionBarTone(false, { kind: "cancelled", n: 3 }, false)).toBe("");
    expect(actionBarTone(false, null, false)).toBe("");
  });
});
