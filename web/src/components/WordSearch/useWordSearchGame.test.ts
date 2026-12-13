import { afterEach, describe, expect, it, beforeEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/preact";
import { useWordSearchGame } from "./useWordSearchGame";
import { getLinearPath, formatTime, generateWordSearchShareSummary } from "./utils";
import { loadStoredProgress } from "./word-search-save";
import { throwOnLocalStorage } from "../../test/throwing-storage";
import validPuzzle from "../../tests/fixtures/word-search.daily.json";
import type { WordSearchPuzzle } from "../../lib/word-search-types";
import { getMessages } from "../../i18n/catalog";

describe("Word Search utilities", () => {
  it("computes horizontal linear paths", () => {
    const path = getLinearPath({ row: 0, col: 0 }, { row: 0, col: 3 });
    expect(path).toEqual([
      { row: 0, col: 0 },
      { row: 0, col: 1 },
      { row: 0, col: 2 },
      { row: 0, col: 3 },
    ]);
  });

  it("computes reverse vertical linear paths", () => {
    const path = getLinearPath({ row: 3, col: 2 }, { row: 1, col: 2 });
    expect(path).toEqual([
      { row: 3, col: 2 },
      { row: 2, col: 2 },
      { row: 1, col: 2 },
    ]);
  });

  it("computes diagonal linear paths", () => {
    const path = getLinearPath({ row: 1, col: 1 }, { row: 3, col: 3 });
    expect(path).toEqual([
      { row: 1, col: 1 },
      { row: 2, col: 2 },
      { row: 3, col: 3 },
    ]);
  });

  it("returns empty array for non-linear paths", () => {
    const path = getLinearPath({ row: 0, col: 0 }, { row: 1, col: 2 });
    expect(path).toEqual([]);
  });

  it("formats elapsed time properly", () => {
    expect(formatTime(0)).toBe("00:00");
    expect(formatTime(65)).toBe("01:05");
    expect(formatTime(135)).toBe("02:15");
  });

  it("generates compliant share summary with the game link", () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    expect(generateWordSearchShareSummary(puzzle, 5, 5, 135, "pt-BR")).toBe(
      "K-pop Quiz #1 · Caça-palavras\n5/5 (02:15)\n" +
        "https://kpopquiz.online/pt-br/caca-palavras/?s=word-search",
    );
    expect(generateWordSearchShareSummary(puzzle, 5, 5, 135, "en")).toBe(
      "K-pop Quiz #1 · Word search\n5/5 (02:15)\n" +
        "https://kpopquiz.online/en/word-search/?s=word-search",
    );
  });
});

describe("useWordSearchGame hook", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useRealTimers();
  });

  it("initializes with empty found words and status in_progress", () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    expect(result.current.foundWordIds).toEqual([]);
    expect(result.current.status).toBe("in_progress");
    expect(result.current.clueMode).toBe(false);
  });

  it("finds a word via pointer events forward", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(target.start_row, target.start_col);
    });
    expect(result.current.anchorCell).toEqual({ row: target.start_row, col: target.start_col });

    await act(() => {
      result.current.handleCellPointerEnter(target.end_row, target.end_col);
      result.current.handleCellPointerUp(target.end_row, target.end_col);
    });

    expect(result.current.foundWordIds).toContain(target.id);
    expect(result.current.anchorCell).toBeNull();
    expect(result.current.lastCheck).toMatchObject({ kind: "found", wordId: target.id });
  });

  it("finds a word via reverse coordinates", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(target.end_row, target.end_col);
    });
    await act(() => {
      result.current.handleCellPointerUp(target.start_row, target.start_col);
    });

    expect(result.current.foundWordIds).toContain(target.id);
  });

  it("navigates grid and selects word via keyboard", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.word === "LEESUNGMIN")!; // from (0,0) to (9,0)
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    // Start at (0,0)
    await act(() => {
      result.current.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter" }));
    });
    expect(result.current.anchorCell).toEqual({ row: 0, col: 0 });

    // Move down 9 times to (9,0)
    for (let i = 0; i < 9; i++) {
      await act(() => {
        result.current.handleKeyDown(new KeyboardEvent("keydown", { key: "ArrowDown" }));
      });
    }
    expect(result.current.focusedCell).toEqual({ row: 9, col: 0 });

    // Press Enter to confirm selection
    await act(() => {
      result.current.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter" }));
    });

    expect(result.current.foundWordIds).toContain(target.id);
  });

  it("processes keys pressed faster than the grid re-renders", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.word === "LEESUNGMIN")!; // from (0,0) to (9,0)
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));
    const { handleKeyDown } = result.current;
    const press = (key: string) => handleKeyDown(new KeyboardEvent("keydown", { key }));

    await act(() => {
      press("Enter");
      for (let i = 0; i < 9; i++) press("ArrowDown");
      press("Enter");
    });

    expect(result.current.focusedCell).toEqual({ row: 9, col: 0 });
    expect(result.current.anchorCell).toBeNull();
    expect(result.current.foundWordIds).toContain(target.id);
  });

  it("selects a word via two clicks (first click to anchor, second click to validate)", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    // Click 1 on start cell
    await act(() => {
      result.current.handleCellPointerDown(target.start_row, target.start_col);
      result.current.handleCellPointerUp(target.start_row, target.start_col);
    });
    // Anchor remains on start cell
    expect(result.current.anchorCell).toEqual({ row: target.start_row, col: target.start_col });

    // Hover moves to end cell
    await act(() => {
      result.current.handleCellPointerEnter(target.end_row, target.end_col);
    });
    expect(result.current.activePath.length).toBe(target.word.length);

    // Click 2 on end cell
    await act(() => {
      result.current.handleCellPointerDown(target.end_row, target.end_col);
      result.current.handleCellPointerUp(target.end_row, target.end_col);
    });

    expect(result.current.foundWordIds).toContain(target.id);
    expect(result.current.anchorCell).toBeNull();
  });

  it("cancels anchor when clicking the anchor cell again", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(0, 0);
      result.current.handleCellPointerUp(0, 0);
    });
    expect(result.current.anchorCell).toEqual({ row: 0, col: 0 });

    await act(() => {
      result.current.handleCellPointerDown(0, 0);
      result.current.handleCellPointerUp(0, 0);
    });
    expect(result.current.anchorCell).toBeNull();
  });

  it("reanchors to new cell if second click is not collinear", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(0, 0);
      result.current.handleCellPointerUp(0, 0);
    });
    expect(result.current.anchorCell).toEqual({ row: 0, col: 0 });

    // (1, 2) is not collinear with (0, 0)
    await act(() => {
      result.current.handleCellPointerDown(1, 2);
      result.current.handleCellPointerUp(1, 2);
    });
    expect(result.current.anchorCell).toEqual({ row: 1, col: 2 });
  });

  it("validates Lee Sungmin when selecting the SUNGMIN subsegment (lines 3 to 9)", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.id === "Q494222")!; // LEESUNGMIN at col 0, rows 0..9
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    // Select subsegment S-U-N-G-M-I-N (row 3 to row 9 in col 0)
    await act(() => {
      result.current.handleCellPointerDown(3, 0);
      result.current.handleCellPointerUp(3, 0);
    });
    expect(result.current.anchorCell).toEqual({ row: 3, col: 0 });

    await act(() => {
      result.current.handleCellPointerDown(9, 0);
      result.current.handleCellPointerUp(9, 0);
    });

    expect(result.current.foundWordIds).toContain(target.id);
    expect(result.current.anchorCell).toBeNull();
  });

  it("validates Lee Sungmin when selecting SUNGMIN in reverse (lines 9 to 3)", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.id === "Q494222")!;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(9, 0);
      result.current.handleCellPointerEnter(3, 0);
      result.current.handleCellPointerUp(3, 0);
    });

    expect(result.current.foundWordIds).toContain(target.id);
  });

  it("toggles easy mode and clueMode", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    expect(result.current.easyMode).toBe(false);
    expect(result.current.clueMode).toBe(false);

    await act(() => {
      result.current.setEasyMode(true);
    });
    expect(result.current.easyMode).toBe(true);
    expect(result.current.clueMode).toBe(true);
  });

  it("reports a miss and a repeat, and clears the verdict when the next selection starts", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(0, 0);
      result.current.handleCellPointerUp(0, 2);
    });
    const letters = puzzle.grid[0]!.slice(0, 3).join("");
    expect(result.current.lastCheck).toMatchObject({ kind: "miss", letters });
    const missN = result.current.lastCheck!.n;

    await act(() => {
      result.current.handleCellPointerDown(target.start_row, target.start_col);
    });
    expect(result.current.lastCheck).toBeNull();
    await act(() => {
      result.current.handleCellPointerUp(target.end_row, target.end_col);
    });
    await act(() => {
      result.current.handleCellPointerDown(target.start_row, target.start_col);
      result.current.handleCellPointerUp(target.end_row, target.end_col);
    });
    expect(result.current.lastCheck).toMatchObject({ kind: "repeat", wordId: target.id });
    expect(result.current.lastCheck!.n).toBeGreaterThan(missN);
    expect(result.current.foundWordIds).toEqual([target.id]);
  });

  // Names have at least 3 letters, so two letters never match; they still
  // get a verdict, so a short drag does not look ignored.
  it("reports two letters off every name as a miss", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(0, 1);
      result.current.handleCellPointerUp(0, 2);
    });

    expect(result.current.lastCheck).toMatchObject({ kind: "miss", letters: "HT" });
    expect(getMessages("pt-BR").wordSearch.missFeedback("HT")).toBe("HT não é um dos nomes.");
  });

  it("reports the first two letters of a name as a piece of it", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));
    const dRow = Math.sign(target.end_row - target.start_row);
    const dCol = Math.sign(target.end_col - target.start_col);

    await act(() => {
      result.current.handleCellPointerDown(target.start_row, target.start_col);
      result.current.handleCellPointerUp(target.start_row + dRow, target.start_col + dCol);
    });

    expect(result.current.lastCheck).toMatchObject({ kind: "partial", letters: "SH" });
    expect(result.current.foundWordIds).toEqual([]);
  });

  it("reports a piece inside a name that is not one of its accepted parts", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    // HEE sits inside KIMHEECHUL (row 5, columns 11 to 2), read right to left.
    await act(() => {
      result.current.handleCellPointerDown(5, 8);
      result.current.handleCellPointerUp(5, 6);
    });

    expect(result.current.lastCheck).toMatchObject({ kind: "partial", letters: "HEE" });
    expect(getMessages("pt-BR").wordSearch.partialFeedback("HEE")).toBe("HEE é só um pedaço de um nome. Marque o nome inteiro.");
  });

  it("says a second tap off the start's lines became the new start", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(0, 0);
      result.current.handleCellPointerUp(0, 0);
    });
    await act(() => {
      result.current.handleCellPointerDown(1, 2);
      result.current.handleCellPointerUp(1, 2);
    });

    expect(result.current.anchorCell).toEqual({ row: 1, col: 2 });
    expect(result.current.lastCheck).toMatchObject({ kind: "offline", from: "L" });
  });

  it("cancels the start with a second tap on it, and says so", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(4, 4);
      result.current.handleCellPointerUp(4, 4);
    });
    await act(() => {
      result.current.handleCellPointerDown(4, 4);
      result.current.handleCellPointerUp(4, 4);
    });

    expect(result.current.anchorCell).toBeNull();
    expect(result.current.lastCheck).toMatchObject({ kind: "cancelled" });
  });

  it("cancels the start with Esc pressed anywhere on the page", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(result.current.lastCheck).toBeNull();

    await act(() => {
      result.current.handleCellPointerDown(4, 4);
      result.current.handleCellPointerUp(4, 4);
    });
    await act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });

    expect(result.current.anchorCell).toBeNull();
    expect(result.current.lastCheck).toMatchObject({ kind: "cancelled" });
  });

  it("keeps a drag straight while the finger strays beside the line", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!; // column 10, rows 7 to 0
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(7, 10);
      result.current.handleCellPointerEnter(4.2, 10.45);
      result.current.handleCellPointerEnter(0.3, 9.6);
    });
    expect(result.current.activePath).toHaveLength(8);
    expect(result.current.activePath.every((c) => c.col === 10)).toBe(true);

    await act(() => {
      result.current.handleCellPointerUp(0.3, 9.6);
    });
    expect(result.current.foundWordIds).toEqual([target.id]);
  });

  it("drops a drag that comes back to its first cell, and says so", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(4, 4);
      result.current.handleCellPointerEnter(4, 7);
      result.current.handleCellPointerEnter(4.1, 4.2);
      result.current.handleCellPointerUp(4.1, 4.2);
    });

    expect(result.current.anchorCell).toBeNull();
    expect(result.current.lastCheck).toMatchObject({ kind: "cancelled" });
  });

  it("ends a drag lifted off the grid on the last cell it reached", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(7, 10);
      // Past the top edge: the line stops at row 0.
      result.current.handleCellPointerEnter(-3, 10.2);
    });
    await act(() => {
      window.dispatchEvent(new Event("pointerup"));
    });

    expect(result.current.foundWordIds).toEqual([target.id]);
  });

  it("drops a drag the browser takes over", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(4, 4);
      result.current.handleCellPointerEnter(4, 7);
    });
    await act(() => {
      window.dispatchEvent(new Event("pointercancel"));
    });

    expect(result.current.anchorCell).toBeNull();
    expect(result.current.lastCheck).toMatchObject({ kind: "cancelled" });
    expect(result.current.foundWordIds).toEqual([]);
  });

  it("keeps a tap near a gap a tap when the finger trembles across it", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    // Down at column 5.49 (cell 5), up at 5.51 (nearer cell 6): half a pixel.
    await act(() => {
      result.current.handleCellPointerDown(5, 5.49);
      result.current.handleCellPointerEnter(5, 5.51);
      result.current.handleCellPointerUp(5, 5.51);
    });

    expect(result.current.anchorCell).toEqual({ row: 5, col: 5 });
    expect(result.current.activePath).toEqual([{ row: 5, col: 5 }]);
    expect(result.current.lastCheck).toBeNull();
  });

  it("starts a drag once the finger travels half a cell from where it went down", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(5, 5.3);
      result.current.handleCellPointerEnter(5, 5.7);
    });
    expect(result.current.activePath).toHaveLength(1);

    await act(() => {
      result.current.handleCellPointerEnter(5, 6.2);
    });
    expect(result.current.activePath).toEqual([{ row: 5, col: 5 }, { row: 5, col: 6 }]);
  });

  it("follows only the first finger while it is down", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!; // column 10, rows 7 to 0
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    await act(() => {
      result.current.handleCellPointerDown(7, 10, 1);
      result.current.handleCellPointerEnter(4, 10, 1);
      // A second finger lands, moves and lifts elsewhere.
      result.current.handleCellPointerDown(0, 0, 2);
      result.current.handleCellPointerEnter(0, 3, 2);
      result.current.handleCellPointerUp(0, 3, 2);
    });
    await act(() => {
      window.dispatchEvent(new PointerEvent("pointerup", { pointerId: 2 }));
      window.dispatchEvent(new PointerEvent("pointercancel", { pointerId: 2 }));
    });
    expect(result.current.anchorCell).toEqual({ row: 7, col: 10 });
    expect(result.current.activePath).toHaveLength(4);

    await act(() => {
      result.current.handleCellPointerEnter(0.2, 10, 1);
      result.current.handleCellPointerUp(0.2, 10, 1);
    });
    expect(result.current.foundWordIds).toEqual([target.id]);
  });

  it("leaves the selection as it was when the browser takes a press over before any drag", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    // A start marked by a tap, then a press on the same row that the browser cancels.
    await act(() => {
      result.current.handleCellPointerDown(0, 0);
      result.current.handleCellPointerUp(0, 0);
    });
    await act(() => {
      result.current.handleCellPointerDown(0, 3);
    });
    expect(result.current.activePath).toHaveLength(4);
    await act(() => {
      window.dispatchEvent(new Event("pointercancel"));
    });
    expect(result.current.anchorCell).toEqual({ row: 0, col: 0 });
    expect(result.current.activePath).toEqual([{ row: 0, col: 0 }]);
    expect(result.current.focusedCell).toEqual({ row: 0, col: 0 });
    expect(result.current.lastCheck).toBeNull();

    // A verdict in the bar, then a press with no start that the browser cancels.
    await act(() => {
      result.current.handleCellPointerDown(0, 2);
      result.current.handleCellPointerUp(0, 2);
    });
    expect(result.current.lastCheck).toMatchObject({ kind: "miss" });
    await act(() => {
      result.current.handleCellPointerDown(5, 5);
    });
    await act(() => {
      window.dispatchEvent(new Event("pointercancel"));
    });
    expect(result.current.anchorCell).toBeNull();
    expect(result.current.lastCheck).toMatchObject({ kind: "miss" });
  });

  it("completes game when all words are found", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));

    for (const w of puzzle.words) {
      await act(() => {
        result.current.handleCellPointerDown(w.start_row, w.start_col);
        result.current.handleCellPointerUp(w.end_row, w.end_col);
      });
    }

    expect(result.current.status).toBe("completed");
    expect(result.current.foundWordIds.length).toBe(puzzle.words.length);
  });
});

describe("restored word search invariants", () => {
  beforeEach(() => localStorage.clear());
  it("drops unknown words from a completed save", () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    localStorage.setItem(`kpop-word-search-${puzzle.puzzle_id}`, JSON.stringify({
      foundWordIds: ["unknown"], status: "completed", elapsedSeconds: 1,
    }));
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));
    expect(result.current.status).toBe("in_progress");
    expect(result.current.foundWordIds).toEqual([]);
  });
  it("ignores pointer and keyboard selection after giving up", async () => {
    const puzzle = validPuzzle as unknown as WordSearchPuzzle;
    const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));
    await act(() => result.current.giveUp());
    await act(() => {
      result.current.handleCellPointerDown(0, 0);
      result.current.handleCellPointerEnter(0, 1);
      result.current.handleCellPointerUp(0, 1);
      result.current.handleKeyDown(new KeyboardEvent("keydown", { key: "Enter" }));
    });
    expect(result.current.anchorCell).toBeNull();
    expect(result.current.lastCheck).toBeNull();
  });

  describe("when localStorage throws", () => {
    afterEach(() => vi.restoreAllMocks());

    it("starts empty and still finds a word", async () => {
      throwOnLocalStorage();
      const puzzle = validPuzzle as unknown as WordSearchPuzzle;
      expect(loadStoredProgress("kpop-word-search-test")).toEqual({
        foundWordIds: [], elapsedSeconds: 0, status: "in_progress", easyMode: false, clueMode: false,
      });
      const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
      const { result } = renderHook(() => useWordSearchGame(puzzle, "pt-BR"));
      await act(() => result.current.handleCellPointerDown(target.start_row, target.start_col));
      await act(() => {
        result.current.handleCellPointerEnter(target.end_row, target.end_col);
        result.current.handleCellPointerUp(target.end_row, target.end_col);
      });
      expect(result.current.foundWordIds).toContain(target.id);
    });
  });
});
