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

  it("ignores a save with an unknown status", () => {
    localStorage.setItem(`kpop_guess_state_${puzzle.puzzle_id}`, JSON.stringify({
      guesses: [], feedbacks: [], status: "broken", highContrast: false,
    }));
    const { result } = renderHook(() => useNameGuessGame(puzzle));
    expect(result.current.status).toBe("playing");
    act(() => result.current.addLetter("T"));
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

  it("handles adding and removing letters within word length limit", () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    act(() => {
      result.current.addLetter("t");
      result.current.addLetter("W");
      result.current.addLetter("i");
    });
    expect(result.current.currentInput).toBe("TWI");

    act(() => {
      result.current.removeLetter();
    });
    expect(result.current.currentInput).toBe("TW");

    act(() => {
      result.current.addLetter("I");
      result.current.addLetter("C");
      result.current.addLetter("E");
      result.current.addLetter("X"); // Exceeds word length
    });
    expect(result.current.currentInput).toBe("TWICE");
  });

  it("rejects guesses with insufficient letters", () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    act(() => {
      result.current.addLetter("T");
      result.current.addLetter("W");
    });

    act(() => {
      result.current.submitGuess();
    });

    expect(result.current.errorMessage).toBe("notEnoughLetters");
    expect(result.current.guesses).toEqual([]);
  });

  it("rejects guesses not in valid_guesses list", () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    act(() => {
      // "ZZZZZ" is not in valid_guesses
      ["Z", "Z", "Z", "Z", "Z"].forEach((l) => result.current.addLetter(l));
    });

    act(() => {
      result.current.submitGuess();
    });

    expect(result.current.errorMessage).toBe("notInWordList");
    expect(result.current.guesses).toEqual([]);
  });

  it("accepts valid guess, records feedback, updates keyboard, and wins", () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    act(() => {
      ["T", "W", "I", "C", "E"].forEach((l) => result.current.addLetter(l));
    });

    act(() => {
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

    act(() => result.current.finishReveal(0));

    expect(result.current.revealing).toBe(false);
    expect(result.current.keyStatuses.T).toBe("correct");
  });

  it("restores saved rows as already revealed, so only rows sent afterwards wait for their reveal", () => {
    localStorage.setItem(`kpop_guess_state_${puzzle.puzzle_id}`, JSON.stringify({
      guesses: ["ALICE"], feedbacks: [["absent", "absent", "correct", "correct", "correct"]], status: "playing", highContrast: false,
    }));
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    expect(result.current.revealed).toBe(1);
    expect(result.current.revealing).toBe(false);
    expect(result.current.keyStatuses.I).toBe("correct");

    act(() => {
      ["L", "I", "G", "H", "T"].forEach((l) => result.current.addLetter(l));
    });
    act(() => result.current.submitGuess());

    expect(result.current.revealed).toBe(1);
    expect(result.current.revealing).toBe(true);
    expect(result.current.keyStatuses.T).toBeUndefined();

    act(() => result.current.finishReveal(1));

    expect(result.current.keyStatuses.T).toBe("present");
  });

  it("colors the keyboard at once with reduced motion", () => {
    vi.stubGlobal("matchMedia", vi.fn((query: string) => ({ matches: query === "(prefers-reduced-motion: reduce)" })));
    try {
      const { result } = renderHook(() => useNameGuessGame(puzzle));
      act(() => {
        ["T", "W", "I", "C", "E"].forEach((l) => result.current.addLetter(l));
      });
      act(() => result.current.submitGuess());

      expect(result.current.revealed).toBe(0);
      expect(result.current.revealing).toBe(false);
      expect(result.current.keyStatuses.T).toBe("correct");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("submits the row typed in the same batch, even through callbacks from the previous render", () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));
    const { addLetter, submitGuess } = result.current;

    act(() => {
      ["T", "W", "I", "C", "E"].forEach((l) => addLetter(l));
      submitGuess();
    });

    expect(result.current.errorMessage).toBeNull();
    expect(result.current.guesses).toEqual(["TWICE"]);
    expect(result.current.currentInput).toBe("");
    expect(result.current.status).toBe("won");
  });

  it("ignores input after the winning guess in the same batch", () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));
    const { addLetter, submitGuess } = result.current;

    act(() => {
      ["T", "W", "I", "C", "E"].forEach((l) => addLetter(l));
      submitGuess();
      addLetter("A");
      submitGuess();
    });

    expect(result.current.guesses).toEqual(["TWICE"]);
    expect(result.current.currentInput).toBe("");
  });

  it("toggles high contrast mode and persists in localStorage", () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    expect(result.current.highContrast).toBe(false);

    act(() => {
      result.current.toggleHighContrast();
    });
    expect(result.current.highContrast).toBe(true);

    const storageKey = `kpop_guess_state_${puzzle.puzzle_id}`;
    const raw = localStorage.getItem(storageKey);
    expect(raw).toBeTruthy();
    expect(JSON.parse(raw!).highContrast).toBe(true);

    act(() => {
      result.current.toggleHighContrast();
    });
    expect(result.current.highContrast).toBe(false);
  });

  it("rejects a repeated guess without consuming an attempt", () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    act(() => {
      ["A", "E", "S", "P", "A"].forEach((l) => result.current.addLetter(l));
    });
    act(() => {
      result.current.submitGuess();
    });
    expect(result.current.guesses).toEqual(["AESPA"]);

    act(() => {
      ["A", "E", "S", "P", "A"].forEach((l) => result.current.addLetter(l));
    });
    act(() => {
      result.current.submitGuess();
    });

    expect(result.current.errorMessage).toBe("alreadyGuessed");
    expect(result.current.guesses).toEqual(["AESPA"]);
    expect(result.current.status).toBe("playing");
  });

  it("reveals the answer when the player gives up", () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    act(() => {
      result.current.giveUp();
    });

    expect(result.current.status).toBe("lost");
    expect(result.current.currentInput).toBe("");
  });

  it("resets game when resetGame is invoked", () => {
    const { result } = renderHook(() => useNameGuessGame(puzzle));

    act(() => {
      ["T", "W", "I", "C", "E"].forEach((l) => result.current.addLetter(l));
    });

    act(() => {
      result.current.submitGuess();
    });
    expect(result.current.status).toBe("won");

    act(() => {
      result.current.resetGame();
    });
    expect(result.current.status).toBe("playing");
    expect(result.current.guesses).toEqual([]);
  });

  describe("when localStorage throws", () => {
    afterEach(() => vi.restoreAllMocks());

    it("plays a round to the win and resets it", () => {
      throwOnLocalStorage();
      const { result } = renderHook(() => useNameGuessGame(puzzle));
      act(() => {
        ["T", "W", "I", "C", "E"].forEach((l) => result.current.addLetter(l));
      });
      act(() => result.current.submitGuess());
      expect(result.current.status).toBe("won");
      act(() => result.current.resetGame());
      expect(result.current.status).toBe("playing");
      expect(result.current.guesses).toEqual([]);
    });
  });
});
