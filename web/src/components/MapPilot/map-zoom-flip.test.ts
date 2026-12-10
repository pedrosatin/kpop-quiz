import { describe, expect, it } from "vitest";
import { flipTransform, placeView, sameMapRect } from "./map-zoom-flip";

describe("placeView", () => {
  it("centers a wider view with letterboxing on the y axis", () => {
    const placed = placeView(
      { x: 0, y: 20, width: 1200, height: 480 },
      { left: 10, top: 20, width: 300, height: 200 },
    );
    expect(placed.k).toBeCloseTo(300 / 1200);
    expect(placed.ox).toBeCloseTo(10);
    expect(placed.oy).toBeCloseTo(20 + (200 - 480 * (300 / 1200)) / 2);
  });
});

describe("flipTransform", () => {
  it("returns identity when view and rect are unchanged", () => {
    const view = { x: 0, y: 20, width: 1200, height: 480 };
    const rect = { left: 0, top: 100, width: 300, height: 150 };
    const { tx, ty, s } = flipTransform(view, rect, view, rect);
    expect(s).toBeCloseTo(1);
    expect(tx).toBeCloseTo(0);
    expect(ty).toBeCloseTo(0);
  });

  it("scales from the previous fit when zooming into a smaller viewBox", () => {
    const world = { x: 0, y: 20, width: 1200, height: 480 };
    const zoomed = { x: 400, y: 100, width: 300, height: 150 };
    const full = { left: 0, top: 100, width: 300, height: 150 };
    const shrunk = { left: 0, top: 100, width: 300, height: 120 };
    const { tx, ty, s } = flipTransform(world, full, zoomed, shrunk);
    const kWorld = Math.min(full.width / world.width, full.height / world.height);
    const kZoom = Math.min(shrunk.width / zoomed.width, shrunk.height / zoomed.height);
    expect(s).toBeCloseTo(kWorld / kZoom);
    expect(Number.isFinite(tx)).toBe(true);
    expect(Number.isFinite(ty)).toBe(true);
  });
});

describe("sameMapRect", () => {
  it("compares all four fields", () => {
    const a = { x: 1, y: 2, width: 3, height: 4 };
    expect(sameMapRect(a, { ...a })).toBe(true);
    expect(sameMapRect(a, { ...a, x: 0 })).toBe(false);
  });
});
