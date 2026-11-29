import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CrosswordPuzzle } from "../../data/crossword";
import { throwOnLocalStorage } from "../../test/throwing-storage";
import { clearCrosswordSave, crosswordStorageKey, loadCrosswordSave, storeCrosswordSave } from "./crossword-save";

const puzzle = { dataset_version: "a".repeat(64), cells: [] } as unknown as CrosswordPuzzle;
const today = { dataset_version: "b".repeat(64), cells: [] } as unknown as CrosswordPuzzle;
const archiveDay = { dataset_version: "c".repeat(64), cells: [] } as unknown as CrosswordPuzzle;

describe("crossword save when localStorage throws", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("reads no save and writes nothing without throwing", () => {
    localStorage.setItem(crosswordStorageKey({ dataset_version: "b".repeat(64) }), "{}");
    throwOnLocalStorage();
    expect(loadCrosswordSave(puzzle)).toBeNull();
    expect(() => storeCrosswordSave(puzzle, { values: {}, checks: 0, status: "playing" })).not.toThrow();
    expect(() => clearCrosswordSave(puzzle)).not.toThrow();
  });
});

describe("crossword archive saves leave today's progress alone", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it("opening an archive day does not prune today's daily save", () => {
    storeCrosswordSave(today, { values: { "0:0": "A" }, checks: 1, status: "playing" });
    const todayKey = crosswordStorageKey(today);
    expect(localStorage.getItem(todayKey)).not.toBeNull();

    expect(loadCrosswordSave(archiveDay, true)).toBeNull();
    expect(localStorage.getItem(todayKey)).not.toBeNull();

    storeCrosswordSave(archiveDay, { values: { "1:1": "B" }, checks: 0, status: "playing" }, true);
    expect(localStorage.getItem(todayKey)).not.toBeNull();
    expect(localStorage.getItem(crosswordStorageKey(archiveDay, true))).not.toBeNull();
  });

  it("opening today does not prune an archive save", () => {
    storeCrosswordSave(archiveDay, { values: { "1:1": "B" }, checks: 0, status: "playing" }, true);
    const archiveKey = crosswordStorageKey(archiveDay, true);

    expect(loadCrosswordSave(today)).toBeNull();
    expect(localStorage.getItem(archiveKey)).not.toBeNull();
  });
});
