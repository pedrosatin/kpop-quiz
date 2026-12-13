import { useGameAnalytics } from "../../lib/game-analytics";
import { getLocalStorageItem, removeLocalStorageItem, setLocalStorageItem } from "../../lib/local-storage";
import { useCallback, useEffect, useMemo, useReducer } from "preact/hooks";
import { prefersReducedMotion } from "../../lib/motion";
import { isDailyBoardRound } from "../../lib/player-stats";
import type { NameGuessPuzzle, Locale } from "../../lib/quiz-types";
import type { GameStatus, LetterStatus } from "./types";

function computeFeedback(target: string, guess: string): LetterStatus[] {
  const n = target.length;
  const result: (LetterStatus | null)[] = new Array(n).fill(null);
  const counts: Record<string, number> = {};

  for (const char of target) {
    counts[char] = (counts[char] || 0) + 1;
  }

  for (let i = 0; i < n; i++) {
    if (guess[i] === target[i]) {
      result[i] = "correct";
      counts[guess[i]!] = (counts[guess[i]!] || 1) - 1;
    }
  }

  for (let i = 0; i < n; i++) {
    if (result[i] === null) {
      const char = guess[i]!;
      if (counts[char] && counts[char] > 0) {
        result[i] = "present";
        counts[char] -= 1;
      } else {
        result[i] = "absent";
      }
    }
  }

  return result as LetterStatus[];
}

interface SavedGameState {
  guesses: string[];
  feedbacks: LetterStatus[][];
  status: GameStatus;
  highContrast: boolean;
  hintsUsed?: number;
}

export type ErrorCode = "notEnoughLetters" | "tooManyLetters" | "notInWordList" | "alreadyGuessed";

interface GameState {
  guesses: string[];
  feedbacks: LetterStatus[][];
  currentInput: string;
  status: GameStatus;
  errorMessage: ErrorCode | null;
  highContrast: boolean;
  hintsUsed: number;
  /** A letter past the end of the row was refused and announced; set until the row gets shorter. */
  overflowWarned: boolean;
  revealed: number;
}

type GameAction =
  | { type: "addLetter"; char: string; puzzle: NameGuessPuzzle }
  | { type: "removeLetter" }
  | { type: "submitGuess"; puzzle: NameGuessPuzzle }
  | { type: "revealHint"; index: number; total: number }
  | { type: "giveUp" }
  | { type: "toggleHighContrast" }
  | { type: "clearError" }
  | { type: "finishReveal"; row: number }
  | { type: "reset" }
  | { type: "restore"; saved: SavedGameState; hintsUsed: number };

const INITIAL_STATE: GameState = {
  guesses: [],
  feedbacks: [],
  currentInput: "",
  status: "playing",
  errorMessage: null,
  highContrast: false,
  hintsUsed: 0,
  overflowWarned: false,
  revealed: 0,
};

function nameGuessReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case "addLetter": {
      if (state.status !== "playing") return state;
      const clean = action.char.toUpperCase();
      if (!/^[A-Z]$/.test(clean)) return state;
      if (state.currentInput.length < action.puzzle.word_length) {
        return { ...state, currentInput: state.currentInput + clean, errorMessage: null };
      }
      if (state.overflowWarned) return state;
      return { ...state, errorMessage: "tooManyLetters", overflowWarned: true };
    }
    case "removeLetter":
      if (state.status !== "playing") return state;
      return { ...state, currentInput: state.currentInput.slice(0, -1), errorMessage: null, overflowWarned: false };
    case "submitGuess": {
      if (state.status !== "playing") return state;
      const { puzzle } = action;
      const guess = state.currentInput;
      if (guess.length !== puzzle.word_length) {
        return { ...state, errorMessage: "notEnoughLetters" };
      }
      if (!puzzle.valid_guesses.includes(guess)) {
        return { ...state, errorMessage: "notInWordList" };
      }
      if (state.guesses.includes(guess)) {
        return { ...state, errorMessage: "alreadyGuessed" };
      }
      const guesses = [...state.guesses, guess];
      const feedbacks = [...state.feedbacks, computeFeedback(puzzle.target.normalized_name, guess)];
      let status: GameStatus = "playing";
      if (guess === puzzle.target.normalized_name) {
        status = "won";
      } else if (guesses.length >= puzzle.max_attempts) {
        status = "lost";
      }
      return { ...state, guesses, feedbacks, currentInput: "", status, errorMessage: null, overflowWarned: false };
    }
    case "revealHint":
      if (state.status !== "playing" || state.hintsUsed !== action.index || action.index >= action.total) return state;
      return { ...state, hintsUsed: state.hintsUsed + 1 };
    case "giveUp":
      if (state.status !== "playing") return state;
      return { ...state, status: "lost", currentInput: "", errorMessage: null };
    case "toggleHighContrast":
      return { ...state, highContrast: !state.highContrast };
    case "clearError":
      return state.errorMessage === null ? state : { ...state, errorMessage: null };
    case "finishReveal":
      return action.row < state.revealed ? state : { ...state, revealed: action.row + 1 };
    case "reset":
      return {
        ...state,
        hintsUsed: 0,
        guesses: [],
        feedbacks: [],
        currentInput: "",
        status: "playing",
        errorMessage: null,
        overflowWarned: false,
        revealed: 0,
      };
    case "restore":
      return {
        ...state,
        guesses: action.saved.guesses,
        feedbacks: action.saved.feedbacks,
        status: action.saved.status || "playing",
        highContrast: Boolean(action.saved.highContrast),
        hintsUsed: action.hintsUsed,
        revealed: action.saved.guesses.length,
      };
  }
}

function restoreHintCount(value: unknown, total: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= total ? value : 0;
}

function revealedKeyStatuses(guesses: string[], feedbacks: LetterStatus[][], settled: number) {
  const map: Record<string, LetterStatus> = {};
  for (let g = 0; g < settled; g++) {
    const word = guesses[g]!;
    const fb = feedbacks[g]!;
    for (let i = 0; i < word.length; i++) {
      const letter = word[i]!;
      const current = map[letter];
      const status = fb[i]!;
      if (status === "correct") {
        map[letter] = "correct";
      } else if (status === "present" && current !== "correct") {
        map[letter] = "present";
      } else if (!current) {
        map[letter] = status;
      }
    }
  }
  return map;
}

function restoredState(storageKey: string, totalHints: number): GameState {
  const raw = getLocalStorageItem(storageKey);
  if (!raw) return INITIAL_STATE;
  try {
    const parsed = JSON.parse(raw) as SavedGameState;
    if (Array.isArray(parsed.guesses) && Array.isArray(parsed.feedbacks)
      && ["playing", "won", "lost"].includes(parsed.status)) {
      return nameGuessReducer(INITIAL_STATE, { type: "restore", saved: parsed, hintsUsed: restoreHintCount(parsed.hintsUsed, totalHints) });
    }
  } catch {
  }
  return INITIAL_STATE;
}

export function nameGuessMatchId(puzzle: NameGuessPuzzle): string {
  return `name-guess-${puzzle.puzzle_id}`;
}

export function useNameGuessGame(puzzle: NameGuessPuzzle, locale: Locale = "pt-BR", archive = false) {
  const totalHints = puzzle.target.clues?.hints?.length ?? 0;
  const storageKey = `kpop_guess_state_${puzzle.puzzle_id}`;

  const [state, dispatch] = useReducer(nameGuessReducer, undefined, () => restoredState(storageKey, totalHints));
  const { guesses, feedbacks, currentInput, status, errorMessage, highContrast, hintsUsed, revealed } = state;

  const { start: startAnalytics, reset: resetAnalytics } = useGameAnalytics(
    {
      game: "name-guess",
      locale,
      isDaily: () => !archive && isDailyBoardRound("name-guess", puzzle, nameGuessMatchId(puzzle)),
      outcome: status === "won" ? "win" : status === "lost" ? (guesses.length < puzzle.max_attempts ? "give_up" : "loss") : null,
    },
    status !== "playing",
    guesses.length > 0 || hintsUsed > 0,
  );

  useEffect(() => {
    if (guesses.length === 0 && hintsUsed === 0 && !highContrast && status === "playing") return;
    const payload: SavedGameState = { guesses, feedbacks, status, highContrast, hintsUsed };
    setLocalStorageItem(storageKey, JSON.stringify(payload));
  }, [guesses, feedbacks, status, highContrast, hintsUsed, storageKey]);

  useEffect(() => {
    if (!errorMessage) return;
    const timer = setTimeout(() => dispatch({ type: "clearError" }), 2500);
    return () => clearTimeout(timer);
  }, [errorMessage]);

  const addLetter = useCallback(
    (char: string) => {
      if (status === "playing" && /^[a-zA-Z]$/.test(char) && currentInput.length < puzzle.word_length) startAnalytics();
      dispatch({ type: "addLetter", char, puzzle });
    },
    [puzzle, status, currentInput, startAnalytics]
  );

  const removeLetter = useCallback(() => dispatch({ type: "removeLetter" }), []);

  const submitGuess = useCallback(() => dispatch({ type: "submitGuess", puzzle }), [puzzle]);

  const revealHint = useCallback(() => {
    if (status !== "playing" || hintsUsed >= totalHints) return;
    startAnalytics();
    dispatch({ type: "revealHint", index: hintsUsed, total: totalHints });
  }, [hintsUsed, status, totalHints, startAnalytics]);

  const giveUp = useCallback(() => {
    if (status === "playing") startAnalytics();
    dispatch({ type: "giveUp" });
  }, [status, startAnalytics]);

  const toggleHighContrast = useCallback(() => dispatch({ type: "toggleHighContrast" }), []);

  const finishReveal = useCallback((row: number) => dispatch({ type: "finishReveal", row }), []);

  const resetGame = useCallback(() => {
    resetAnalytics();
    dispatch({ type: "reset" });
    removeLocalStorageItem(storageKey);
  }, [storageKey, resetAnalytics]);

  const settled = prefersReducedMotion() ? guesses.length : revealed;

  const keyStatuses = useMemo(
    () => revealedKeyStatuses(guesses, feedbacks, settled),
    [guesses, feedbacks, settled],
  );

  return {
    guesses,
    feedbacks,
    currentInput,
    status,
    errorMessage,
    highContrast,
    hintsUsed,
    revealHint,
    revealed,
    revealing: settled < guesses.length,
    keyStatuses,
    addLetter,
    removeLetter,
    submitGuess,
    giveUp,
    toggleHighContrast,
    finishReveal,
    resetGame,
  };
}
