import { act, renderHook } from "@testing-library/preact";
import { describe, expect, it } from "vitest";
import { useSelection } from "./useSelection";

const dimensions = { rows: 6, cols: 6 };
const grid = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => "A"));

describe("useSelection drag updates", () => {
  it("updates the selection once per cell the drag crosses", async () => {
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return useSelection({ dimensions, grid, playing: true, judge: () => null });
    });

    await act(() => result.current.handleCellPointerDown(2, 0, 1));
    const afterDown = renders;
    for (const col of [0.8, 0.9, 1.1, 1.3, 1.7, 2.2, 2.4]) {
      await act(() => result.current.handleCellPointerEnter(2, col, 1));
    }

    expect(renders - afterDown).toBe(2);
    expect(result.current.anchorCell).toEqual({ row: 2, col: 0 });
    expect(result.current.currentHoverCell).toEqual({ row: 2, col: 2 });
    expect(result.current.focusedCell).toEqual({ row: 2, col: 2 });
  });
});
