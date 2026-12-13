import { act, renderHook } from "@testing-library/preact";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import fixture from "../../../public/data/code-groups.pilot.json";
import type { CodeGroupsPuzzle } from "../../data/code-groups";
import { throwOnLocalStorage } from "../../test/throwing-storage";
import { clearCodeGroupsSave, codeGroupsStorageKey, loadCodeGroupsSave, storeCodeGroupsSave } from "./code-groups-save";
import { codeGroupsMatchId, useCodeGroupsGame } from "./useCodeGroupsGame";

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

it("names the match after the puzzle id", () => {
  const puzzle = fixture as CodeGroupsPuzzle;
  expect(codeGroupsMatchId(puzzle)).toBe(`code-${puzzle.puzzle_id}`);
});

it("counts same-turn duplicate submission once and refuses a later repeat without an attempt", async () => {
  const puzzle = fixture as CodeGroupsPuzzle;
  const { result } = renderHook(() => useCodeGroupsGame(puzzle, "pt-BR"));
  const guess = [...puzzle.secret].reverse();
  await act(() => { guess.forEach((id, index) => result.current.selectValue(index, id)); });
  await act(() => {
    result.current.submit();
    result.current.submit();
  });
  expect(result.current.history).toHaveLength(1);
  await act(() => result.current.submit());
  expect(result.current.history).toHaveLength(1);
  expect(result.current.feedback).toEqual({ kind: "alreadyGuessed" });
  // Changing one slot makes it a new guess again.
  await act(() => result.current.selectValue(0, guess[1]!));
  await act(() => result.current.selectValue(1, guess[0]!));
  await act(() => result.current.submit());
  expect(result.current.history).toHaveLength(2);
  expect(result.current.feedback?.kind).toBe("attempt");
});

it("plays a guess without a save when localStorage throws", async () => {
  const puzzle = fixture as CodeGroupsPuzzle;
  localStorage.setItem(codeGroupsStorageKey("2000-01-01"), "{}");
  throwOnLocalStorage();
  expect(loadCodeGroupsSave(puzzle)).toBeNull();
  expect(() => storeCodeGroupsSave(puzzle, { history: [], selection: [] })).not.toThrow();
  expect(() => clearCodeGroupsSave(puzzle)).not.toThrow();
  const { result } = renderHook(() => useCodeGroupsGame(puzzle, "pt-BR"));
  const guess = [...puzzle.secret].reverse();
  await act(() => { guess.forEach((id, index) => result.current.selectValue(index, id)); });
  await act(() => result.current.submit());
  expect(result.current.history).toHaveLength(1);
});
