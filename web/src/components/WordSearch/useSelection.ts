import { requireDefined } from "../../lib/guards";
import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { WordSearchDimensions } from "../../lib/word-search-types";
import type { CellCoord, SelectionCheck } from "./types";
import { sameCell } from "./geometry";
import { handleWordSearchKeyDown } from "./keyboard";
import { resolveTap, type SelectionVerdict } from "./selection";
import { usePointerGesture, type DragState, type Snapshot } from "./usePointerGesture";

type Report = SelectionVerdict | { kind: "offline"; from: string } | { kind: "cancelled" };

const DIALOG = '[role="dialog"], [aria-modal="true"]';
const OWN_MODAL = '.modal-card[aria-modal="true"]';

function dialogOwnsEscape(target: EventTarget | null): boolean {
  const inside = (target as Element | null)?.closest?.(DIALOG);
  return Boolean(inside ?? document.querySelector(OWN_MODAL));
}

function offlineReport(grid: string[][], { row, col }: CellCoord): Report {
  return { kind: "offline", from: grid[row]?.[col] ?? "" };
}

export interface SelectionOptions {
  dimensions: WordSearchDimensions;
  grid: string[][];
  playing: boolean;
  /** Scores a straight selection; null when there is nothing to say. */
  judge: (start: CellCoord, end: CellCoord) => SelectionVerdict | null;
}

/**
 * The selection on the grid: the start marked by a tap or Enter, the line
 * dragged from it, and the verdict of the last selection for the bar.
 *
 * Pointer positions are in cell units and may fall between cells (see
 * geometry.ts). A tap takes the nearest cell; a drag keeps a straight line
 * from the cell where it began. Keys and pointers can arrive faster than
 * re-renders, so handlers read and write refs, not the values of the last
 * render.
 */
export function useSelection({ dimensions, grid, playing, judge }: SelectionOptions) {
  const [focusedCell, setFocusedCell] = useState<CellCoord>({ row: 0, col: 0 });
  const [anchorCell, setAnchorState] = useState<CellCoord | null>(null);
  const [currentHoverCell, setHoverState] = useState<CellCoord | null>(null);
  const [lastCheck, setCheckState] = useState<SelectionCheck | null>(null);
  const checkCount = useRef(0);
  const checkRef = useRef<SelectionCheck | null>(lastCheck);
  checkRef.current = lastCheck;

  const focusedRef = useRef<CellCoord>(focusedCell);
  focusedRef.current = focusedCell;
  const anchorRef = useRef<CellCoord | null>(anchorCell);
  anchorRef.current = anchorCell;
  const hoverRef = useRef<CellCoord | null>(currentHoverCell);
  hoverRef.current = currentHoverCell;
  const drag = useRef<DragState | null>(null);

  const setLastCheck = useCallback((check: SelectionCheck | null) => {
    checkRef.current = check;
    setCheckState(check);
  }, []);

  const report = useCallback((check: Report) => {
    setLastCheck({ ...check, n: ++checkCount.current });
  }, [setLastCheck]);

  const focusCell = useCallback((cell: CellCoord) => {
    if (sameCell(focusedRef.current, cell)) return;
    focusedRef.current = cell;
    setFocusedCell(cell);
  }, []);

  const setHover = useCallback((cell: CellCoord | null) => {
    if (cell === hoverRef.current || sameCell(hoverRef.current, cell)) return;
    hoverRef.current = cell;
    setHoverState(cell);
  }, []);

  const setAnchor = useCallback((cell: CellCoord | null) => {
    anchorRef.current = cell;
    setAnchorState(cell);
    setHover(cell);
  }, [setHover]);

  const clear = useCallback(() => {
    drag.current = null;
    setAnchor(null);
  }, [setAnchor]);

  const cancel = useCallback(() => {
    drag.current = null;
    if (!anchorRef.current) return;
    setAnchor(null);
    report({ kind: "cancelled" });
  }, [report, setAnchor]);

  const finish = useCallback((start: CellCoord, end: CellCoord) => {
    if (sameCell(start, end)) {
      cancel();
      return;
    }
    const verdict = judge(start, end);
    if (verdict) report(verdict);
    setAnchor(null);
  }, [cancel, judge, report, setAnchor]);

  const tap = useCallback((target: CellCoord, prior: CellCoord | null) => {
    const action = resolveTap(prior, target);
    if (action === "cancel") cancel();
    else if (action === "check") finish(requireDefined(prior, "Missing selection start"), target);
    else {
      if (action === "offline") report(offlineReport(grid, requireDefined(prior, "Missing selection start")));
      else setLastCheck(null);
      setAnchor(target);
    }
  }, [cancel, finish, grid, report, setAnchor, setLastCheck]);

  const snapshot = useCallback((): Snapshot => ({
    anchor: anchorRef.current,
    hover: hoverRef.current,
    focus: focusedRef.current,
    check: checkRef.current,
  }), []);

  const restore = useCallback((before: Snapshot) => {
    setAnchor(before.anchor);
    setHover(before.hover);
    focusCell(before.focus);
    setLastCheck(before.check);
  }, [focusCell, setAnchor, setHover, setLastCheck]);

  const clearCheck = useCallback(() => setLastCheck(null), [setLastCheck]);

  const pointer = usePointerGesture({
    dimensions,
    drag,
    snapshot,
    restore,
    focusCell,
    setHover,
    setAnchor,
    clearCheck,
    finish,
    tap,
    cancel,
  });

  const playingRef = useRef(playing);
  playingRef.current = playing;
  const cancelRef = useRef(cancel);
  cancelRef.current = cancel;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || dialogOwnsEscape(e.target)) return;
      if (anchorRef.current && playingRef.current) cancelRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    handleWordSearchKeyDown(e, {
      focusedCell: focusedRef.current,
      anchorCell: anchorRef.current,
      dimensions,
      setFocusedCell: focusCell,
      setCurrentHoverCell: setHover,
      tap: (cell) => tap(cell, anchorRef.current),
      cancel,
    });
  }, [dimensions, focusCell, setHover, tap, cancel]);

  return {
    focusedCell,
    setFocusedCell: focusCell,
    anchorCell,
    currentHoverCell,
    lastCheck,
    ...pointer,
    handleKeyDown,
    clear,
  };
}
