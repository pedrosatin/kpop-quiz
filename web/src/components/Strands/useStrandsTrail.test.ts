import { act, renderHook } from "@testing-library/preact";
import { describe, expect, it } from "vitest";
import { useStrandsTrail } from "./useStrandsTrail";

const dimensions = { rows: 5, cols: 5 };
const grid = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => "A"));

describe("useStrandsTrail drag updates", () => {
  it("updates the trail once per cell the drag crosses", async () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useStrandsTrail({ dimensions, grid, playing: true, judge: () => null });
    });

    await act(() => result.current.handleCellPointerDown(2, 0, 1));
    const afterDown = renders;
    for (const col of [0.6, 0.8, 1.2, 1.4, 1.6, 2.1, 2.3]) {
      await act(() => result.current.handleCellPointerEnter(2, col, 1));
    }

    expect(renders - afterDown).toBe(2);
    expect(result.current.path).toEqual([
      { row: 2, col: 0 },
      { row: 2, col: 1 },
      { row: 2, col: 2 },
    ]);
    expect(result.current.focusedCell).toEqual({ row: 2, col: 2 });
  });
});
