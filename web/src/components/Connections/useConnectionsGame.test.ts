import { renderHook, act } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import validPuzzleJson from "../../tests/fixtures/connections.daily.json";
import type { ConnectionsPuzzle } from "../../lib/quiz-types";
import { createInitialPlayerStats, loadPlayerStats } from "../../lib/player-stats";
import { dailyBoardRound, useRecordDailyMatch } from "../../lib/use-record-daily-match";
import { throwOnLocalStorage } from "../../test/throwing-storage";
import { loadSavedState } from "./connections-save";
import { connectionsMatchId, useConnectionsGame } from "./useConnectionsGame";

const puzzle = validPuzzleJson as unknown as ConnectionsPuzzle;

async function submitIds(result: { current: ReturnType<typeof useConnectionsGame> }, ids: string[]) {
  await act(() => {
    ids.forEach((id) => result.current.toggleSelectItem(id));
  });
  let res;
  await act(() => {
    res = result.current.submitGuess();
  });
  return res;
}

describe("useConnectionsGame state machine", () => {
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

  it("names the match after the puzzle id", () => {
    expect(connectionsMatchId(puzzle)).toBe(`connections-${puzzle.puzzle_id}`);
  });

  it("initializes with 4 mistakes, empty selection and shuffled board items", () => {
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    expect(result.current.mistakesRemaining).toBe(4);
    expect(result.current.gameStatus).toBe("in_progress");
    expect(result.current.selectedItemIds).toEqual([]);
    expect(result.current.solvedCategoryIds).toEqual([]);
    expect(result.current.boardItemIds).toHaveLength(16);
  });

  it("selects items up to 4 and deselects on toggle", async () => {
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    const [id0, id1, id2, id3, id4] = puzzle.items.map((i) => i.id);

    await act(() => {
      result.current.toggleSelectItem(id0!);
      result.current.toggleSelectItem(id1!);
    });
    expect(result.current.selectedItemIds).toEqual([id0, id1]);

    await act(() => { result.current.toggleSelectItem(id0!); });
    expect(result.current.selectedItemIds).toEqual([id1]);

    await act(() => {
      result.current.toggleSelectItem(id0!);
      result.current.toggleSelectItem(id2!);
      result.current.toggleSelectItem(id3!);
    });
    expect(result.current.selectedItemIds).toHaveLength(4);

    await act(() => { result.current.toggleSelectItem(id4!); });
    expect(result.current.selectedItemIds).toHaveLength(4);
    expect(result.current.selectedItemIds).not.includes(id4);
  });

  it("clears selection with clearSelection", async () => {
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    await act(() => {
      result.current.toggleSelectItem(puzzle.items[0]!.id);
      result.current.toggleSelectItem(puzzle.items[1]!.id);
    });
    expect(result.current.selectedItemIds).toHaveLength(2);
    await act(() => { result.current.clearSelection(); });
    expect(result.current.selectedItemIds).toEqual([]);
  });

  it("shuffles board items with shuffleItems", async () => {
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    const initialOrder = [...result.current.boardItemIds];
    await act(() => { result.current.shuffleItems(); });
    expect(result.current.boardItemIds).toHaveLength(16);
    expect(new Set(result.current.boardItemIds)).toEqual(new Set(initialOrder));
  });

  it("correctly identifies a solved category", async () => {
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    const jypCategory = puzzle.categories.find((c) => c.id === "cat_jyp")!;
    const guessResult = await submitIds(result, jypCategory.item_ids);

    expect(guessResult).toEqual({ success: true, oneAway: false, category: jypCategory });
    expect(result.current.solvedCategoryIds).toEqual(["cat_jyp"]);
    expect(result.current.selectedItemIds).toEqual([]);
    expect(result.current.boardItemIds).toHaveLength(12);
    expect(result.current.mistakesRemaining).toBe(4);
  });

  it("detects one-away proximity feedback on incorrect guess", async () => {
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    const jypCategory = puzzle.categories.find((c) => c.id === "cat_jyp")!;
    const oneSm = puzzle.categories.find((c) => c.id === "cat_sm")!.item_ids[0]!;
    const guess = [...jypCategory.item_ids.slice(0, 3), oneSm];

    const guessResult = await submitIds(result, guess);
    expect(guessResult).toEqual({ success: false, oneAway: true });
    expect(result.current.mistakesRemaining).toBe(3);
  });

  it("handles duplicate guesses without deducting additional mistakes", async () => {
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    const wrong = [puzzle.items[0]!.id, puzzle.items[4]!.id, puzzle.items[8]!.id, puzzle.items[12]!.id];

    await submitIds(result, wrong);
    expect(result.current.mistakesRemaining).toBe(3);

    let duplicate: ReturnType<typeof result.current.submitGuess> | undefined;
    await act(() => { duplicate = result.current.submitGuess(); });
    expect(duplicate).toMatchObject({ alreadyGuessed: true });
    expect(result.current.mistakesRemaining).toBe(3);
  });

  it("ends in defeat and reveals all categories when 4 mistakes are exhausted", async () => {
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    const wrong = [
      [puzzle.items[0]!.id, puzzle.items[4]!.id, puzzle.items[8]!.id, puzzle.items[12]!.id],
      [puzzle.items[1]!.id, puzzle.items[5]!.id, puzzle.items[9]!.id, puzzle.items[13]!.id],
      [puzzle.items[2]!.id, puzzle.items[6]!.id, puzzle.items[10]!.id, puzzle.items[14]!.id],
      [puzzle.items[3]!.id, puzzle.items[7]!.id, puzzle.items[11]!.id, puzzle.items[15]!.id],
    ];

    for (let i = 0; i < 4; i++) {
      await act(() => { result.current.clearSelection(); });
      await submitIds(result, wrong[i]!);
    }

    expect(result.current.mistakesRemaining).toBe(0);
    expect(result.current.gameStatus).toBe("lost");
    expect(result.current.solvedCategoryIds).toHaveLength(4);
    expect(result.current.boardItemIds).toHaveLength(0);
  });

  it("ends in victory when all 4 categories are solved", async () => {
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    for (const cat of puzzle.categories) {
      await act(() => { result.current.clearSelection(); });
      await submitIds(result, cat.item_ids);
    }
    expect(result.current.gameStatus).toBe("won");
    expect(result.current.solvedCategoryIds).toHaveLength(4);
    expect(result.current.boardItemIds).toHaveLength(0);
  });

  it("persists game progress to localStorage and restores it", async () => {
    const key = `kpop-connections-${puzzle.puzzle_id}`;
    const { result, unmount } = renderHook(() => useConnectionsGame(puzzle));
    const jypCategory = puzzle.categories.find((c) => c.id === "cat_jyp")!;

    await submitIds(result, jypCategory.item_ids);
    expect(localStorage.getItem(key)).not.toBeNull();
    unmount();

    const { result: newResult } = renderHook(() => useConnectionsGame(puzzle));
    expect(newResult.current.solvedCategoryIds).toEqual(["cat_jyp"]);
    expect(newResult.current.boardItemIds).toHaveLength(12);
  });

  it("resets state on restartGame", async () => {
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    const jypCategory = puzzle.categories.find((c) => c.id === "cat_jyp")!;
    await submitIds(result, jypCategory.item_ids);
    expect(result.current.solvedCategoryIds).toHaveLength(1);

    await act(() => { result.current.restartGame(); });
    expect(result.current.solvedCategoryIds).toEqual([]);
    expect(result.current.mistakesRemaining).toBe(4);
    expect(result.current.gameStatus).toBe("in_progress");
  });

  it("ignores corrupted saved state with empty boardItemIds or missing fields", () => {
    const key = `kpop-connections-${puzzle.puzzle_id}`;
    localStorage.setItem(
      key,
      JSON.stringify({ boardItemIds: [], solvedCategoryIds: [], guessHistory: [], mistakesRemaining: 4, gameStatus: "in_progress" })
    );
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    expect(result.current.boardItemIds).toHaveLength(16);
  });

  it("restores a finished game, whose board is empty", () => {
    const key = `kpop-connections-${puzzle.puzzle_id}`;
    const saved = {
      solvedCategoryIds: puzzle.categories.map((c) => c.id),
      mistakesRemaining: 0,
      guessHistory: [],
      gameStatus: "lost",
      boardItemIds: [],
    };
    localStorage.setItem(key, JSON.stringify(saved));
    expect(loadSavedState(key)).toEqual(saved);
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    expect(result.current.gameStatus).toBe("lost");
    expect(result.current.boardItemIds).toEqual([]);
  });

  it("discards a finished save that does not add up", () => {
    const key = `kpop-connections-${puzzle.puzzle_id}`;
    const allIds = puzzle.categories.map((c) => c.id);
    const base = { mistakesRemaining: 2, guessHistory: [] };
    const broken = [
      // Finished, but tiles still on the board.
      { ...base, gameStatus: "won", solvedCategoryIds: allIds, boardItemIds: ["x"] },
      { ...base, gameStatus: "lost", solvedCategoryIds: allIds, boardItemIds: ["x"] },
      // Won with fewer than four categories, or the same one four times.
      { ...base, gameStatus: "won", solvedCategoryIds: allIds.slice(0, 3), boardItemIds: [] },
      { ...base, gameStatus: "won", solvedCategoryIds: [allIds[0], allIds[0], allIds[0], allIds[0]], boardItemIds: [] },
      // Unknown status.
      { ...base, gameStatus: "done", solvedCategoryIds: allIds, boardItemIds: [] },
    ];
    for (const saved of broken) {
      localStorage.setItem(key, JSON.stringify(saved));
      expect(loadSavedState(key)).toBeNull();
    }
    localStorage.setItem(key, JSON.stringify(broken[0]));
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    expect(result.current.gameStatus).toBe("in_progress");
    expect(result.current.boardItemIds).toHaveLength(16);

    const won = { ...base, gameStatus: "won", solvedCategoryIds: allIds, boardItemIds: [] };
    localStorage.setItem(key, JSON.stringify(won));
    expect(loadSavedState(key)).toEqual(won);
  });

  it("reports a repeated guess without counting a mistake", async () => {
    const { result } = renderHook(() => useConnectionsGame(puzzle));
    const ids = [...puzzle.categories[0]!.item_ids.slice(0, 3), puzzle.categories[1]!.item_ids[0]!];
    await submitIds(result, ids);
    expect(result.current.mistakesRemaining).toBe(3);
    let res;
    await act(() => { res = result.current.submitGuess(); });
    expect(res).toEqual({ success: false, oneAway: false, alreadyGuessed: true });
    expect(result.current.mistakesRemaining).toBe(3);
  });

  it("plays a round to the win and records it when localStorage throws", async () => {
    throwOnLocalStorage();
    expect(loadSavedState(`kpop-connections-${puzzle.puzzle_id}`)).toBeNull();
    const { result } = renderHook(() => {
      const game = useConnectionsGame(puzzle);
      const isGameOver = game.gameStatus !== "in_progress";
      useRecordDailyMatch(
        "connections",
        dailyBoardRound(puzzle, connectionsMatchId(puzzle)),
        isGameOver,
        game.gameStatus === "won",
      );
      return game;
    });
    for (const category of puzzle.categories) {
      await submitIds(result, category.item_ids);
    }
    expect(result.current.gameStatus).toBe("won");
    expect(loadPlayerStats()).toEqual(createInitialPlayerStats());
    await act(() => result.current.restartGame());
    expect(result.current.gameStatus).toBe("in_progress");
  });
});
