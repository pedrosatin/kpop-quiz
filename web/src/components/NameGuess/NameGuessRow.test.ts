import { describe, expect, it } from "vitest";
import { revealDelays } from "./NameGuessRow";

describe("revealDelays", () => {
  it("staggers five letters with gaps that shrink", () => {
    expect(revealDelays(5)).toEqual([0, 70, 130, 180, 220]);
  });

  it("keeps shrinking the gap by 10 ms down to a 30 ms floor for longer names", () => {
    expect(revealDelays(3)).toEqual([0, 70, 130]);
    expect(revealDelays(10)).toEqual([0, 70, 130, 180, 220, 250, 280, 310, 340, 370]);
  });
});
