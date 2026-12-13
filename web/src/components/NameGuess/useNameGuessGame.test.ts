import { renderHook, act } from "@testing-library/preact";
import { afterEach, describe, expect, it, beforeEach, vi } from "vitest";
import validPuzzleJson from "../../tests/fixtures/name-guess.daily.json";
import type { NameGuessPuzzle } from "../../lib/quiz-types";
import { throwOnLocalStorage } from "../../test/throwing-storage";
import { useNameGuessGame } from "./useNameGuessGame";

const puzzle = validPuzzleJson as unknown as NameGuessPuzzle;

describe("useNameGuessGame hook", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("ignores a save with an unknown status", async () => {
    localStorage.setItem(`kpop_guess_state_${puzzle.puzzle_id}`, JSON.stringify({
      guesses: [], feedbacks: [], status: "broken", highContrast: false,
    }));
    const { result } = renderHook(() => useNameGuessGame(puzzle));
    expect(result.current.status).toBe("playing");
    await act(() => result.current.addLetter("T"));
    expect(result.current.currentInput).toBe("T");
  });

  it("initializes with clean state", () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    expect(result.current.guesses).toEqual([]);
    expect(result.current.feedbacks).toEqual([]);
    expect(result.current.currentInput).toBe("");
    expect(result.current.status).toBe("playing");
    expect(result.current.errorMessage).toBeNull();
    expect(result.current.highContrast).toBe(false);
  });

  it("handles adding and removing letters within word length limit", async () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    await act(() => {
      result.current.addLetter("t");
      result.current.addLetter("W");
      result.current.addLetter("i");
    });
    expect(result.current.currentInput).toBe("TWI");

    await act(() => {
      result.current.removeLetter();
    });
    expect(result.current.currentInput).toBe("TW");

    await act(() => {
      result.current.addLetter("I");
      result.current.addLetter("C");
      result.current.addLetter("E");
      result.current.addLetter("X"); // Exceeds word length
    });
    expect(result.current.currentInput).toBe("TWICE");
  });

  it("rejects guesses with insufficient letters", async () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    await act(() => {
      result.current.addLetter("T");
      result.current.addLetter("W");
    });

    await act(() => {
      result.current.submitGuess();
    });

    expect(result.current.errorMessage).toBe("notEnoughLetters");
    expect(result.current.guesses).toEqual([]);
  });

  it("rejects guesses not in valid_guesses list", async () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    await act(() => {
      // "ZZZZZ" is not in valid_guesses
      ["Z", "Z", "Z", "Z", "Z"].forEach((l) => result.current.addLetter(l));
    });

    await act(() => {
      result.current.submitGuess();
    });

    expect(result.current.errorMessage).toBe("notInWordList");
    expect(result.current.guesses).toEqual([]);
  });

  it("accepts valid guess, records feedback, updates keyboard, and wins", async () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    await act(() => {
      ["T", "W", "I", "C", "E"].forEach((l) => result.current.addLetter(l));
    });

    await act(() => {
      result.current.submitGuess();
    });

    expect(result.current.guesses).toEqual(["TWICE"]);
    expect(result.current.status).toBe("won");
    expect(result.current.feedbacks[0]).toEqual([
      "correct",
      "correct",
      "correct",
      "correct",
      "correct",
    ]);
    expect(result.current.revealing).toBe(true);
    expect(result.current.keyStatuses.T).toBeUndefined();

    await act(() => result.current.finishReveal(0));

    expect(result.current.revealing).toBe(false);
    expect(result.current.keyStatuses.T).toBe("correct");
  });

  it("restores saved rows as already revealed, so only rows sent afterwards wait for their reveal", async () => {
    localStorage.setItem(`kpop_guess_state_${puzzle.puzzle_id}`, JSON.stringify({
      guesses: ["ALICE"], feedbacks: [["absent", "absent", "correct", "correct", "correct"]], status: "playing", highContrast: false,
    }));
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    expect(result.current.revealed).toBe(1);
    expect(result.current.revealing).toBe(false);
    expect(result.current.keyStatuses.I).toBe("correct");

    await act(() => {
      ["L", "I", "G", "H", "T"].forEach((l) => result.current.addLetter(l));
    });
    await act(() => result.current.submitGuess());

    expect(result.current.revealed).toBe(1);
    expect(result.current.revealing).toBe(true);
    expect(result.current.keyStatuses.T).toBeUndefined();

    await act(() => result.current.finishReveal(1));

    expect(result.current.keyStatuses.T).toBe("present");
  });

  it("colors the keyboard at once with reduced motion", async () => {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" })));
    try {
      const { result } = renderHook(() => useNameGuessGame(puzzle));
      await act(() => {
        ["T", "W", "I", "C", "E"].forEach((l) => result.current.addLetter(l));
      });
      await act(() => result.current.submitGuess());

      expect(result.current.revealed).toBe(0);
      expect(result.current.revealing).toBe(false);
      expect(result.current.keyStatuses.T).toBe("correct");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("submits the row typed in the same batch, even through callbacks from the previous render", async () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));
    const { addLetter, submitGuess } = result.current;

    await act(() => {
      ["T", "W", "I", "C", "E"].forEach((l) => addLetter(l));
      submitGuess();
    });

    expect(result.current.errorMessage).toBeNull();
    expect(result.current.guesses).toEqual(["TWICE"]);
    expect(result.current.currentInput).toBe("");
    expect(result.current.status).toBe("won");
  });

  it("ignores input after the winning guess in the same batch", async () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));
    const { addLetter, submitGuess } = result.current;

    await act(() => {
      ["T", "W", "I", "C", "E"].forEach((l) => addLetter(l));
      submitGuess();
      addLetter("A");
      submitGuess();
    });

    expect(result.current.guesses).toEqual(["TWICE"]);
    expect(result.current.currentInput).toBe("");
  });

  it("toggles high contrast mode and persists in localStorage", async () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    expect(result.current.highContrast).toBe(false);

    await act(() => {
      result.current.toggleHighContrast();
    });
    expect(result.current.highContrast).toBe(true);

    const storageKey = `kpop_guess_state_${puzzle.puzzle_id}`;
    const raw = localStorage.getItem(storageKey);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!).highContrast).toBe(true);

    await act(() => {
      result.current.toggleHighContrast();
    });
    expect(result.current.highContrast).toBe(false);
  });

  it("rejects a repeated guess without consuming an attempt", async () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    await act(() => {
      ["A", "E", "S", "P", "A"].forEach((l) => result.current.addLetter(l));
    });
    await act(() => {
      result.current.submitGuess();
    });
    expect(result.current.guesses).toEqual(["AESPA"]);

    await act(() => {
      ["A", "E", "S", "P", "A"].forEach((l) => result.current.addLetter(l));
    });
    await act(() => {
      result.current.submitGuess();
    });

    expect(result.current.errorMessage).toBe("alreadyGuessed");
    expect(result.current.guesses).toEqual(["AESPA"]);
    expect(result.current.status).toBe("playing");
  });

  it("reveals the answer when the player gives up", async () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    await act(() => {
      result.current.giveUp();
    });

    expect(result.current.status).toBe("lost");
    expect(result.current.currentInput).toBe("");
  });

  it("resets game when resetGame is invoked", async () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    await act(() => {
      ["T", "W", "I", "C", "E"].forEach((l) => result.current.addLetter(l));
    });

    await act(() => {
      result.current.submitGuess();
    });
    expect(result.current.status).toBe("won");

    await act(() => {
      result.current.resetGame();
    });
    expect(result.current.status).toBe("playing");
    expect(result.current.guesses).toEqual([]);
  });

  describe("when localStorage throws", () => {
    afterEach(() => vi.restoreAllMocks());

    it("plays a round to the win and resets it", async () => {
      throwOnLocalStorage();
      const { result } = renderHook(() => useNameGuessGame(puzzle));
      await act(() => {
        ["T", "W", "I", "C", "E"].forEach((l) => result.current.addLetter(l));
      });
      await act(() => result.current.submitGuess());
      expect(result.current.status).toBe("won");
      await act(() => result.current.resetGame());
      expect(result.current.status).toBe("playing");
      expect(result.current.guesses).toEqual([]);
    });
  });
});
