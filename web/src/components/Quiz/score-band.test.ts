import { describe, expect, it } from "vitest";
import { quizScoreBand } from "./score-band";

describe("quizScoreBand", () => {
  it.each([
    [0, "low"],
    [1, "low"],
    [2, "low"],
    [3, "low"],
    [4, "mid"],
    [5, "mid"],
    [6, "mid"],
    [7, "high"],
    [8, "high"],
    [9, "high"],
    [10, "perfect"],
  ] as const)("maps %i/10 to %s", (correct, band) => {
    expect(quizScoreBand(correct, 10)).toBe(band);
  });

  it("scales the 10-question frontiers when the total differs", () => {
    expect(quizScoreBand(0, 5)).toBe("low");
    expect(quizScoreBand(1, 5)).toBe("low");
    expect(quizScoreBand(2, 5)).toBe("mid");
    expect(quizScoreBand(3, 5)).toBe("mid");
    expect(quizScoreBand(4, 5)).toBe("high");
    expect(quizScoreBand(5, 5)).toBe("perfect");
    expect(quizScoreBand(10, 11)).toBe("high");
    expect(quizScoreBand(11, 11)).toBe("perfect");
    expect(quizScoreBand(14, 15)).toBe("high");
    expect(quizScoreBand(15, 15)).toBe("perfect");
    expect(quizScoreBand(6, 20)).toBe("low");
    expect(quizScoreBand(7, 20)).toBe("mid");
    expect(quizScoreBand(12, 20)).toBe("mid");
    expect(quizScoreBand(13, 20)).toBe("high");
    expect(quizScoreBand(19, 20)).toBe("high");
    expect(quizScoreBand(20, 20)).toBe("perfect");
  });

  it("treats an empty round as the low band", () => {
    expect(quizScoreBand(0, 0)).toBe("low");
  });
});
