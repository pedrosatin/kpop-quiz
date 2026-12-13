import { useEffect, useRef } from "preact/hooks";
import type { CellCoord } from "./types";
import { sameCell } from "./geometry";
import { measureCells, pointerPosition, releasePointer, type CellBoxes } from "./pointer";
import { WordSearchCell } from "./word-search-cell";
import { cellKey } from "./word-search-state";

interface Gesture {
  pointerId: number;
  boxes: CellBoxes | null;
}

/** Minimum board shape shared by Word Search and Strands. */
export interface LetterGridBoard {
  dimensions: { rows: number; cols: number };
  grid: string[][];
}

export interface WordSearchGridProps {
  board: LetterGridBoard;
  gridLabel: string;
  cellAria: (
    row: number,
    col: number,
    letter: string,
    selected: boolean,
    found: boolean,
    revealed?: boolean,
  ) => string;
  focusedCell: CellCoord;
  anchorCell: CellCoord | null;
  activePath: CellCoord[];
  foundCellsMap: Map<string, number>;
  revealedCells?: Set<string>;
  /** Extra class on a found cell (for example a spangram highlight). */
  cellExtraClass?: (row: number, col: number) => string | undefined;
  /** Positions in cell units; they may fall between cells or off the grid. */
  onCellPointerDown: (row: number, col: number, pointerId: number) => void;
  onCellPointerEnter: (row: number, col: number, pointerId: number) => void;
  onCellPointerUp: (row: number, col: number, pointerId: number) => void;
  onKeyDown: (e: KeyboardEvent) => void;
}

function useGridGestureListeners(gesture: { current: Gesture | null }) {
  useEffect(() => {
    const stale = () => {
      if (gesture.current) gesture.current.boxes = null;
    };
    const end = (e: PointerEvent) => {
      if (gesture.current?.pointerId === e.pointerId) gesture.current = null;
    };
    window.addEventListener("scroll", stale, { capture: true, passive: true });
    window.addEventListener("resize", stale);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
    return () => {
      window.removeEventListener("scroll", stale, { capture: true });
      window.removeEventListener("resize", stale);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
    };
  }, [gesture]);
}

function useFocusedCellSync(gridRef: { current: HTMLDivElement | null }, focusedCell: CellCoord) {
  useEffect(() => {
    const focusedEl = gridRef.current?.querySelector<HTMLElement>(
      `[data-row="${focusedCell.row}"][data-col="${focusedCell.col}"]`
    );
    if (focusedEl && document.activeElement && gridRef.current?.contains(document.activeElement)) {
      focusedEl.focus();
    }
  }, [gridRef, focusedCell]);
}

/**
 * Shared letter grid used by Word Search and Strands. Pointer and keyboard
 * semantics stay in the caller; this component only renders cells and routes
 * pointer coordinates in cell units.
 */
export function WordSearchGrid({
  board,
  gridLabel,
  cellAria,
  focusedCell,
  anchorCell,
  activePath,
  foundCellsMap,
  revealedCells,
  cellExtraClass,
  onCellPointerDown,
  onCellPointerEnter,
  onCellPointerUp,
  onKeyDown,
}: WordSearchGridProps) {
  const { rows, cols } = board.dimensions;
  const gridRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);

  const activeCoordSet = new Set(activePath.map(cellKey));

  useFocusedCellSync(gridRef, focusedCell);
  useGridGestureListeners(gesture);

  const cellBoxes = () => {
    const current = gesture.current;
    if (!current) return measureCells(gridRef.current);
    current.boxes ??= measureCells(gridRef.current);
    return current.boxes;
  };

  const positionOf = (e: PointerEvent) => pointerPosition(cellBoxes(), board.dimensions, e);

  const handleGridPointerDown = (e: PointerEvent) => {
    gesture.current ??= { pointerId: e.pointerId, boxes: null };
    const position = positionOf(e);
    if (!position) return;
    e.preventDefault();
    releasePointer(e);
    onCellPointerDown(position.row, position.col, e.pointerId);
  };

  const handleGridPointerMove = (e: PointerEvent) => {
    if (e.buttons === 0 && !anchorCell) return;
    const position = positionOf(e);
    if (position) onCellPointerEnter(position.row, position.col, e.pointerId);
  };

  const handleGridPointerUp = (e: PointerEvent) => {
    const position = positionOf(e);
    if (position) onCellPointerUp(position.row, position.col, e.pointerId);
  };

  const gridRows = board.grid.map((rowLetters, r) => ({
    id: `row-${r}`,
    r,
    rowLetters,
  }));

  return (
    <div
      ref={gridRef}
      class="word-search-grid"
      role="grid"
      aria-label={gridLabel}
      tabIndex={-1}
      onKeyDown={onKeyDown}
      onPointerDown={handleGridPointerDown}
      onPointerMove={handleGridPointerMove}
      onPointerUp={handleGridPointerUp}
      style={{
        "--grid-rows": rows,
        "--grid-cols": cols,
      }}
    >
      {gridRows.map(({ id, r, rowLetters }) => (
        <div class="word-search-row" role="row" key={id}>
          {rowLetters.map((letter, c) => {
            const here = { row: r, col: c };
            const key = cellKey(here);
            const color = foundCellsMap.get(key);
            const extra = cellExtraClass?.(r, c);
            return (
              <WordSearchCell
                key={key}
                row={r}
                col={c}
                letter={letter}
                color={color}
                selected={activeCoordSet.has(key)}
                revealed={color === undefined && (revealedCells?.has(key) ?? false)}
                anchor={sameCell(anchorCell, here)}
                focused={sameCell(focusedCell, here)}
                ariaLabel={cellAria(
                  r,
                  c,
                  letter,
                  activeCoordSet.has(key),
                  color !== undefined,
                  color === undefined && (revealedCells?.has(key) ?? false),
                )}
                extraClass={extra}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
