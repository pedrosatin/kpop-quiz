import { describe, expect, it } from "vitest";
import { autoScrollStep, dragOffsetY, insertionIndex, neighborShift } from "./timeline-drag-geometry";

describe("timeline drag geometry", () => {
  const uniform = [
    { top: 0, height: 80 },
    { top: 88, height: 80 },
    { top: 176, height: 80 },
    { top: 264, height: 80 },
  ];

  const varied = [
    { top: 0, height: 60 },
    { top: 68, height: 140 },
    { top: 216, height: 80 },
  ];

  it("picks the insertion index from the pointer y against card boundaries", () => {
    expect(insertionIndex(-20, uniform, 8)).toBe(0);
    expect(insertionIndex(83, uniform, 8)).toBe(0);
    expect(insertionIndex(84, uniform, 8)).toBe(1);
    expect(insertionIndex(172, uniform, 8)).toBe(2);
    expect(insertionIndex(500, uniform, 8)).toBe(3);
    expect(insertionIndex(10, [uniform[0]!], 8)).toBe(0);
  });

  it("handles cards with different heights without gaps or inversion", () => {
    expect(insertionIndex(63, varied, 8)).toBe(0);
    expect(insertionIndex(64, varied, 8)).toBe(1);
    expect(insertionIndex(211, varied, 8)).toBe(1);
    expect(insertionIndex(212, varied, 8)).toBe(2);
  });

  it("computes neighbor shifts for downward, upward and stationary targets", () => {
    expect(neighborShift(0, 0, 2, 88)).toBe(0);
    expect(neighborShift(1, 0, 2, 88)).toBe(-88);
    expect(neighborShift(2, 0, 2, 88)).toBe(-88);
    expect(neighborShift(3, 0, 2, 88)).toBe(0);

    expect(neighborShift(0, 3, 1, 88)).toBe(0);
    expect(neighborShift(1, 3, 1, 88)).toBe(88);
    expect(neighborShift(2, 3, 1, 88)).toBe(88);
    expect(neighborShift(3, 3, 1, 88)).toBe(0);

    expect(neighborShift(1, 1, 1, 88)).toBe(0);
  });

  it("tracks pointer movement plus page scroll and initial settle offset", () => {
    expect(dragOffsetY(0, 250, 100, 120, 40)).toBe(230);
    expect(dragOffsetY(-30, 110, 100, 0, 0)).toBe(-20);
  });

  it("computes edge autoscroll steps only inside the top and bottom zones", () => {
    expect(autoScrollStep(200, 480, 48, 40, 12)).toBe(0);
    expect(autoScrollStep(440, 480, 48, 40, 12)).toBe(0);
    expect(autoScrollStep(475, 480, 48, 40, 12)).toBeGreaterThan(0);
    expect(autoScrollStep(480, 480, 48, 40, 12)).toBe(12);
    expect(autoScrollStep(10, 480, 48, 40, 12)).toBeLessThan(0);
    expect(autoScrollStep(0, 480, 48, 40, 12)).toBe(-12);
    expect(autoScrollStep(10, 0, 48, 40, 12)).toBe(0);
  });
});
