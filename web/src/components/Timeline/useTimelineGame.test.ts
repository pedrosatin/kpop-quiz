import { afterEach, describe, expect, it, beforeEach, vi } from "vitest";
import { renderHook, act } from "@testing-library/preact";
import type { TimelinePuzzle, TimelineEvent } from "../../lib/timeline-types";
import validTimeline from "../../tests/fixtures/timeline.daily.json";
import { useTimelineGame } from "./useTimelineGame";
import {
  calculateScore,
  generateTimelineShareText,
  getCanonicalChronologicalOrder,
  getInitialTimelineEventIds,
  getInitialTimelineOrder,
  loadTimelineDraft,
  loadTimelineSavedState,
  saveTimelineDraft,
  saveTimelineState,
} from "./timeline-utils";
import { throwOnLocalStorage } from "../../test/throwing-storage";

const puzzle = validTimeline as unknown as TimelinePuzzle;
const reversedPuzzle: TimelinePuzzle = {
  ...puzzle,
  events: [...puzzle.events].toReversed(),
};

describe("useTimelineGame and timeline utils", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("initializes with a deterministic non-solution order and canonical order", () => {
    const expectedIds = getInitialTimelineEventIds(reversedPuzzle);
    const canonicalIds = getCanonicalChronologicalOrder(reversedPuzzle.events).map((e) => e.id);

    const { result } = renderHook(() => useTimelineGame(reversedPuzzle, "pt-BR"));
    expect(result.current.gameStatus).toBe("in_progress");
    expect(result.current.orderedEventIds).toEqual(expectedIds);
    expect(result.current.orderedEventIds).not.toEqual(canonicalIds);
    expect(new Set(result.current.orderedEventIds).size).toBe(reversedPuzzle.events.length);
    expect([...result.current.orderedEventIds].toSorted()).toEqual([...canonicalIds].toSorted());
    expect(result.current.score).toBe(0);
    expect(result.current.results).toEqual([]);
    expect(result.current.shareText).toBe("");
    expect(result.current.canonicalOrder.map((e) => e.date)).toEqual([
      "1997", "1999", "2011", "2017", "2021",
    ]);
  });

  it("keeps the same initial order for the same puzzle identity across locales and artifact order", () => {
    const fromCanonical = getInitialTimelineEventIds(puzzle);
    const fromReversed = getInitialTimelineEventIds(reversedPuzzle);
    expect(fromCanonical).toEqual(fromReversed);

    const { result: pt } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    const { result: en } = renderHook(() => useTimelineGame(puzzle, "en"));
    expect(pt.current.orderedEventIds).toEqual(fromCanonical);
    expect(en.current.orderedEventIds).toEqual(fromCanonical);
  });

  it("never returns the chronological solution as the opening order", () => {
    const seeds = [puzzle.puzzle_id, "seed-a", "seed-b", "0", "timeline-derangement-guard"];
    for (const seed of seeds) {
      const order = getInitialTimelineOrder(puzzle.events, seed);
      const canonical = getCanonicalChronologicalOrder(puzzle.events);
      expect(order.map((e) => e.id)).not.toEqual(canonical.map((e) => e.id));
      expect(order).toHaveLength(puzzle.events.length);
      expect(new Set(order.map((e) => e.id)).size).toBe(puzzle.events.length);
    }
  });

  it("calculates score directly for zero matches, partial matches, and exact matches", () => {
    const canonical = getCanonicalChronologicalOrder(puzzle.events);

    // Exact matches
    const exact = calculateScore(canonical, canonical);
    expect(exact.score).toBe(5);
    expect(exact.results).toEqual([true, true, true, true, true]);

    // Zero matches (cyclically shifted so no event is at its canonical index)
    const zeroOrder = [
      canonical[1]!,
      canonical[2]!,
      canonical[3]!,
      canonical[4]!,
      canonical[0]!,
    ];
    const zero = calculateScore(zeroOrder, canonical);
    expect(zero.score).toBe(0);
    expect(zero.results).toEqual([false, false, false, false, false]);

    // Partial matches (indices 0 and 1 match, remaining indices do not)
    const partialOrder = [
      canonical[0]!,
      canonical[1]!,
      canonical[3]!,
      canonical[4]!,
      canonical[2]!,
    ];
    const partial = calculateScore(partialOrder, canonical);
    expect(partial.score).toBe(2);
    expect(partial.results).toEqual([true, true, false, false, false]);
  });

  it("keeps shareText empty while game is in progress", () => {
    const { result } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    expect(result.current.gameStatus).toBe("in_progress");
    expect(result.current.shareText).toBe("");
  });

  it("sorts chronologically and breaks ties by id", () => {
    const tied: TimelineEvent[] = [
      { ...puzzle.events[0]!, id: "event-b", date: "2010" },
      { ...puzzle.events[1]!, id: "event-a", date: "2010" },
      { ...puzzle.events[2]!, id: "event-c", date: "2005" },
    ];
    const sorted = getCanonicalChronologicalOrder(tied);
    expect(sorted.map((e) => e.id)).toEqual(["event-c", "event-a", "event-b"]);
  });

  it("swaps items on moveUp and moveDown and respects boundaries", async () => {
    const { result } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    const original = [...result.current.orderedEventIds];

    expect(result.current.canMoveUp(0)).toBe(false);
    expect(result.current.canMoveUp(-1)).toBe(false);
    expect(result.current.canMoveDown(0)).toBe(true);
    expect(result.current.canMoveUp(4)).toBe(true);
    expect(result.current.canMoveDown(4)).toBe(false);
    expect(result.current.canMoveDown(5)).toBe(false);

    await act(() => result.current.moveUp(0));
    expect(result.current.orderedEventIds).toEqual(original);

    await act(() => result.current.moveDown(1));
    expect(result.current.orderedEventIds[1]).toBe(original[2]);
    expect(result.current.orderedEventIds[2]).toBe(original[1]);

    await act(() => result.current.moveUp(2));
    expect(result.current.orderedEventIds).toEqual(original);
  });

  it("updates ordering via setOrder and rejects invalid arrays", async () => {
    const { result } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    const reversed = [...puzzle.events].map((e) => e.id).toReversed();

    await act(() => result.current.setOrder(reversed));
    expect(result.current.orderedEventIds).toEqual(reversed);

    await act(() => result.current.setOrder(["invalid-id"]));
    expect(result.current.orderedEventIds).toEqual(reversed);

    await act(() => result.current.setOrder([...reversed.slice(0, 4), reversed[0]!]));
    expect(result.current.orderedEventIds).toEqual(reversed);
  });

  it("evaluates score and booleans on submit", async () => {
    const { result } = renderHook(() => useTimelineGame(reversedPuzzle, "pt-BR"));
    const canonicalIds = result.current.canonicalOrder.map((e) => e.id);
    const partialOrder = [canonicalIds[0]!, canonicalIds[1]!, canonicalIds[4]!, canonicalIds[3]!, canonicalIds[2]!];

    await act(() => result.current.setOrder(partialOrder));
    await act(() => result.current.submit());

    expect(result.current.gameStatus).toBe("submitted");
    expect(result.current.score).toBe(3);
    expect(result.current.results).toEqual([true, true, false, true, false]);
    expect(result.current.shareText).toContain("Pontuação: 3/5 ⭐️");
    expect(result.current.shareText).toContain("🟩 🟩 🟥 🟩 🟥");
  });

  it("treats actions as no-ops once submitted", async () => {
    const { result } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    const canonicalIds = result.current.canonicalOrder.map((e) => e.id);
    await act(() => result.current.setOrder(canonicalIds));
    await act(() => result.current.submit());

    const submittedIds = [...result.current.orderedEventIds];
    expect(result.current.canMoveUp(1)).toBe(false);
    expect(result.current.canMoveDown(1)).toBe(false);

    await act(() => result.current.moveUp(1));
    await act(() => result.current.moveDown(1));
    await act(() => result.current.setOrder([...submittedIds].toReversed()));
    await act(() => result.current.submit());

    expect(result.current.orderedEventIds).toEqual(submittedIds);
    expect(result.current.gameStatus).toBe("submitted");
  });

  it("restores completed game state from localStorage without reshuffling", async () => {
    const key = `kpop-timeline-${puzzle.puzzle_id}`;
    const { result: firstRun } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    const canonicalIds = firstRun.current.canonicalOrder.map((e) => e.id);
    await act(() => firstRun.current.setOrder(canonicalIds));
    await act(() => firstRun.current.submit());

    const { result: secondRun } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    expect(secondRun.current.gameStatus).toBe("submitted");
    expect(secondRun.current.orderedEventIds).toEqual(canonicalIds);
    expect(secondRun.current.score).toBe(5);
    expect(secondRun.current.results).toEqual([true, true, true, true, true]);
    expect(localStorage.getItem(key)).not.toBeNull();
  });

  it("saves the order on each move and restores it before the submit", async () => {
    const key = `kpop-timeline-${puzzle.puzzle_id}`;
    const { result: firstRun, unmount } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    expect(localStorage.getItem(key)).toBeNull();

    await act(() => firstRun.current.moveDown(0));
    const moved = [...firstRun.current.orderedEventIds];
    expect(JSON.parse(localStorage.getItem(key)!)).toEqual({
      puzzleId: puzzle.puzzle_id,
      referenceDate: puzzle.reference_date,
      orderedEventIds: moved,
      submitted: false,
    });
    expect(loadTimelineSavedState(key, puzzle)).toBeNull();
    unmount();

    const { result: secondRun } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    expect(secondRun.current.gameStatus).toBe("in_progress");
    expect(secondRun.current.orderedEventIds).toEqual(moved);

    const reversed = [...moved].toReversed();
    await act(() => secondRun.current.setOrder(reversed));
    expect(loadTimelineDraft(key, puzzle)).toEqual(reversed);
  });

  it("replaces the draft with the submitted save", async () => {
    const key = `kpop-timeline-${puzzle.puzzle_id}`;
    const { result } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    await act(() => result.current.moveUp(1));
    await act(() => result.current.submit());

    expect(loadTimelineDraft(key, puzzle)).toBeNull();
    expect(loadTimelineSavedState(key, puzzle)?.orderedEventIds).toEqual(result.current.orderedEventIds);
  });

  it("discards a draft from another board, another date, or with an invalid order", () => {
    const key = `kpop-timeline-${puzzle.puzzle_id}`;
    const ids = puzzle.events.map((e) => e.id);
    const draft = { puzzleId: puzzle.puzzle_id, referenceDate: puzzle.reference_date, orderedEventIds: ids, submitted: false };
    const rejected: unknown[] = [
      { ...draft, puzzleId: "timeline-other" },
      { ...draft, referenceDate: "2099-01-01" },
      { ...draft, orderedEventIds: ids.slice(0, 4) },
      { ...draft, orderedEventIds: [...ids.slice(0, 4), ids[0]] },
      { ...draft, orderedEventIds: [...ids.slice(0, 4), "event-from-elsewhere"] },
      { ...draft, orderedEventIds: "not-a-list" },
      { ...draft, submitted: undefined },
      [draft],
      null,
    ];
    for (const value of rejected) {
      localStorage.setItem(key, JSON.stringify(value));
      expect(loadTimelineDraft(key, puzzle)).toBeNull();
      const { result, unmount } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
      expect(result.current.gameStatus).toBe("in_progress");
      expect(result.current.orderedEventIds).toEqual(getInitialTimelineEventIds(puzzle));
      unmount();
    }

    localStorage.setItem(key, "{ malformed json");
    expect(loadTimelineDraft(key, puzzle)).toBeNull();
    expect(loadTimelineDraft("", puzzle)).toBeNull();

    localStorage.setItem(key, JSON.stringify(draft));
    expect(loadTimelineDraft(key, puzzle)).toEqual(ids);
  });

  it("does not write a draft when the board only mounts", () => {
    const key = `kpop-timeline-${puzzle.puzzle_id}`;
    const ids = puzzle.events.map((e) => e.id);
    localStorage.setItem(key, JSON.stringify({ puzzleId: "timeline-other", orderedEventIds: ids, submitted: false }));
    renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    expect(JSON.parse(localStorage.getItem(key)!).puzzleId).toBe("timeline-other");
  });

  it("leaves an untouched new game below a perfect score", async () => {
    const { result } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    await act(() => result.current.submit());
    expect(result.current.gameStatus).toBe("submitted");
    expect(result.current.score).toBeLessThan(5);
  });

  it("discards mismatched or corrupt localStorage data", () => {
    const key = `kpop-timeline-${puzzle.puzzle_id}`;
    localStorage.setItem(key, "{ malformed json");
    expect(loadTimelineSavedState(key, puzzle)).toBeNull();

    localStorage.setItem(key, JSON.stringify({ puzzleId: "wrong" }));
    expect(loadTimelineSavedState(key, puzzle)).toBeNull();

    localStorage.setItem(key, JSON.stringify({
      puzzleId: puzzle.puzzle_id,
      referenceDate: "2099-01-01",
      orderedEventIds: puzzle.events.map((e) => e.id),
      submitted: true,
      score: 5,
      results: [true, true, true, true, true],
    }));
    expect(loadTimelineSavedState(key, puzzle)).toBeNull();

    localStorage.setItem(key, JSON.stringify({
      puzzleId: puzzle.puzzle_id,
      referenceDate: puzzle.reference_date,
      orderedEventIds: [puzzle.events[0]!.id],
      submitted: true,
      score: 1,
      results: [true],
    }));
    expect(loadTimelineSavedState(key, puzzle)).toBeNull();

    const { result } = renderHook(() => useTimelineGame(puzzle, "pt-BR"));
    expect(result.current.gameStatus).toBe("in_progress");
  });

  it("discards tampered localStorage entries with incorrect score or fabricated results", () => {
    const key = `kpop-timeline-${puzzle.puzzle_id}`;
    const canonical = getCanonicalChronologicalOrder(puzzle.events);
    const canonicalIds = canonical.map((e) => e.id);

    // Tampered score: evaluation yields 5, but stored score is 3
    localStorage.setItem(
      key,
      JSON.stringify({
        puzzleId: puzzle.puzzle_id,
        referenceDate: puzzle.reference_date,
        orderedEventIds: canonicalIds,
        submitted: true,
        score: 3,
        results: [true, true, true, true, true],
      })
    );
    expect(loadTimelineSavedState(key, puzzle)).toBeNull();

    // Fabricated results: results boolean array does not match evaluation
    localStorage.setItem(
      key,
      JSON.stringify({
        puzzleId: puzzle.puzzle_id,
        referenceDate: puzzle.reference_date,
        orderedEventIds: canonicalIds,
        submitted: true,
        score: 5,
        results: [false, true, true, true, true],
      })
    );
    expect(loadTimelineSavedState(key, puzzle)).toBeNull();

    // Results length mismatch
    localStorage.setItem(
      key,
      JSON.stringify({
        puzzleId: puzzle.puzzle_id,
        referenceDate: puzzle.reference_date,
        orderedEventIds: canonicalIds,
        submitted: true,
        score: 4,
        results: [true, true, true, true],
      })
    );
    expect(loadTimelineSavedState(key, puzzle)).toBeNull();

    // Unsubmitted state in storage
    localStorage.setItem(
      key,
      JSON.stringify({
        puzzleId: puzzle.puzzle_id,
        referenceDate: puzzle.reference_date,
        orderedEventIds: canonicalIds,
        submitted: false,
        score: 5,
        results: [true, true, true, true, true],
      })
    );
    expect(loadTimelineSavedState(key, puzzle)).toBeNull();
  });

  it("rejects a non-boolean give-up flag and restores the persisted give-up", () => {
    const key = `kpop-timeline-${puzzle.puzzle_id}`;
    const state = {
      puzzleId: puzzle.puzzle_id, referenceDate: puzzle.reference_date,
      orderedEventIds: getCanonicalChronologicalOrder(puzzle.events).map(event => event.id),
      submitted: true, score: 5, results: [true, true, true, true, true], gaveUp: "false",
    };
    localStorage.setItem(key, JSON.stringify(state));
    expect(loadTimelineSavedState(key, puzzle)).toBeNull();
    localStorage.setItem(key, JSON.stringify({ ...state, gaveUp: true }));
    const { result } = renderHook(() => useTimelineGame(puzzle, "en"));
    expect(result.current.gaveUp).toBe(true);
    expect(result.current.shareText).toContain("Gave up · Sequence score: 5/5");
  });

  it("formats spoiler-free share text in pt-BR and en", () => {
    const textPt = generateTimelineShareText({
      referenceDate: "2026-09-30",
      score: 4,
      totalEvents: 5,
      results: [true, true, false, true, true],
      locale: "pt-BR",
    });
    expect(textPt).toBe(
      "K-pop Quiz #12 · Linha do Tempo\n" +
      "Pontuação: 4/5 ⭐️\n" +
      "🟩 🟩 🟥 🟩 🟩\n" +
      "https://kpopquiz.online/pt-br/linha-do-tempo/?s=timeline"
    );

    const textEn = generateTimelineShareText({
      referenceDate: "2026-09-30",
      score: 5,
      totalEvents: 5,
      results: [true, true, true, true, true],
      locale: "en",
    });
    expect(textEn).toBe(
      "K-pop Quiz #12 · Timeline\n" +
      "Score: 5/5 ⭐️\n" +
      "🟩 🟩 🟩 🟩 🟩\n" +
      "https://kpopquiz.online/en/timeline/?s=timeline"
    );
  });

  describe("when localStorage throws", () => {
    afterEach(() => vi.restoreAllMocks());

    it("reads no save, writes nothing and still submits", async () => {
      throwOnLocalStorage();
      const key = "kpop-timeline-test";
      expect(loadTimelineDraft(key, puzzle)).toBeNull();
      expect(loadTimelineSavedState(key, puzzle)).toBeNull();
      expect(() => saveTimelineDraft(key, puzzle, getInitialTimelineEventIds(puzzle))).not.toThrow();
      expect(() => saveTimelineState(key, {
        puzzleId: puzzle.puzzle_id,
        referenceDate: puzzle.reference_date,
        orderedEventIds: getInitialTimelineEventIds(puzzle),
        submitted: true,
        score: 0,
        results: [],
      })).not.toThrow();
      const { result } = renderHook(() => useTimelineGame(reversedPuzzle, "pt-BR"));
      await act(() => result.current.submit());
      expect(result.current.gameStatus).toBe("submitted");
    });
  });
});
