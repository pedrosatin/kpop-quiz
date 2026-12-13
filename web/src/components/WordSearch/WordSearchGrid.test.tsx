import { fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WordSearchGrid } from "./WordSearchGrid";

const PITCH = 26;
const center = (index: number) => index * PITCH + 12;
const board = {
  dimensions: { rows: 4, cols: 4 },
  grid: [
    ["A", "B", "C", "D"],
    ["E", "F", "G", "H"],
    ["I", "J", "K", "L"],
    ["M", "N", "O", "P"],
  ],
};

function renderGrid() {
  const onCellPointerEnter = vi.fn<(row: number, col: number, pointerId: number) => void>();
  render(
    <WordSearchGrid
      board={board}
      gridLabel="grade"
      cellAria={(row, col, letter) => `${letter} ${row} ${col}`}
      focusedCell={{ row: 0, col: 0 }}
      anchorCell={null}
      activePath={[]}
      foundCellsMap={new Map()}
      onCellPointerDown={() => {}}
      onCellPointerEnter={onCellPointerEnter}
      onCellPointerUp={() => {}}
      onKeyDown={() => {}}
    />,
  );
  return { grid: screen.getByRole("grid"), onCellPointerEnter };
}

function layOutCells() {
  return vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const x = Number(this.dataset.col ?? 0) * PITCH;
    const y = Number(this.dataset.row ?? 0) * PITCH;
    return { x, y, left: x, top: y, width: 24, height: 24, right: x + 24, bottom: y + 24, toJSON: () => ({}) };
  });
}

function drag(grid: HTMLElement, pointerId: number, cols: number[], between?: () => void) {
  fireEvent.pointerDown(grid, { clientX: center(0), clientY: center(1), buttons: 1, pointerId });
  cols.forEach((col, index) => {
    if (index === Math.floor(cols.length / 2)) between?.();
    fireEvent.pointerMove(grid, { clientX: center(col), clientY: center(1), buttons: 1, pointerId });
  });
  fireEvent.pointerUp(grid, { clientX: center(cols.at(-1)!), clientY: center(1), pointerId });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("WordSearchGrid pointer measurement", () => {
  it("measures the cells once per drag, however many moves it has", () => {
    const { grid, onCellPointerEnter } = renderGrid();
    const rects = layOutCells();

    drag(grid, 3, [0.4, 0.7, 1, 1.3, 1.8, 2.2, 2.6, 3]);

    expect(rects).toHaveBeenCalledTimes(2);
    expect(onCellPointerEnter).toHaveBeenCalledTimes(8);
    expect(onCellPointerEnter).toHaveBeenLastCalledWith(1, 3, 3);
  });

  it("measures again on the next drag and after a scroll during one", () => {
    const { grid } = renderGrid();
    const rects = layOutCells();

    drag(grid, 3, [1, 2, 3]);
    expect(rects).toHaveBeenCalledTimes(2);

    drag(grid, 4, [1, 2, 3, 2], () => window.dispatchEvent(new Event("scroll")));
    expect(rects).toHaveBeenCalledTimes(6);
  });
});
