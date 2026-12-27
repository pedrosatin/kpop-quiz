import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import { useGameAnalytics, type GameOutcome } from "../../lib/game-analytics";
import { isDailyBoardRound } from "../../lib/player-stats";
import type { Locale } from "../../lib/quiz-types";
import type { StrandsPuzzle } from "../../lib/strands-types";
import { strandsWordKey } from "../../lib/strands-types";
import { vibrateOnSuccess } from "../../lib/motion";
import { useAcceptFlash } from "../WordSearch/use-accept-flash";
import { loadStoredProgress, storeProgress } from "../WordSearch/word-search-save";
import {
  foundCellColors,
  isSpangramFound,
  judgeTrail,
  spangramCellKeys,
} from "./trail";
import type { CellCoord, GameStatus } from "./types";
import { useStrandsTrail } from "./useStrandsTrail";

export function strandsMatchId(puzzle: StrandsPuzzle): string {
  return `strands-${puzzle.puzzle_id}`;
}

function ignoreInput(): void {}

function whilePlaying<A extends unknown[]>(
  status: GameStatus,
  handler: (...args: A) => void,
): (...args: A) => void {
  return status === "in_progress" ? handler : ignoreInput;
}

function roundOutcome(
  status: GameStatus,
  foundCount: number,
  totalWords: number,
): GameOutcome | null {
  if (status !== "completed") return null;
  return foundCount >= totalWords ? "win" : "give_up";
}

function useSavedRound(puzzle: StrandsPuzzle) {
  const storageKey = `kpop-strands-${puzzle.puzzle_id}`;
  const saved = useMemo(() => loadStoredProgress(storageKey, new Set(puzzle.words.map(strandsWordKey))), [storageKey, puzzle]);
  const [foundKeys, setFoundKeys] = useState<string[]>(saved.foundWordIds);
  const [elapsedSeconds, setElapsedSeconds] = useState(saved.elapsedSeconds);
  const [status, setStatus] = useState<GameStatus>(saved.status);

  useEffect(() => {
    if (status !== "in_progress") return;
    const interval = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [status]);

  useEffect(() => {
    // Não sobrescreve completed de outra aba, salvo se esta achou mais palavras.
    const valid = new Set(puzzle.words.map(strandsWordKey));
    const stored = loadStoredProgress(storageKey, valid);
    if (stored.status === "completed") {
      const oursIsBetter =
        status === "completed" && foundKeys.length > stored.foundWordIds.length;
      if (!oursIsBetter) return;
    }
    storeProgress(storageKey, { foundWordIds: foundKeys, elapsedSeconds, status });
  }, [storageKey, foundKeys, elapsedSeconds, status, puzzle]);

  return { foundKeys, setFoundKeys, elapsedSeconds, status, setStatus };
}

export function useStrandsGame(
  puzzle: StrandsPuzzle,
  locale: Locale,
  options: { daily?: boolean } = {},
) {
  const daily = options.daily !== false;
  const { foundKeys, setFoundKeys, elapsedSeconds, status, setStatus } = useSavedRound(puzzle);
  const { flash, justAcceptedKeys } = useAcceptFlash();

  const foundRef = useRef(foundKeys);
  foundRef.current = foundKeys;

  const { start: startAnalytics } = useGameAnalytics(
    {
      game: "strands",
      locale,
      isDaily: () => daily && isDailyBoardRound("strands", puzzle, strandsMatchId(puzzle)),
      outcome: roundOutcome(status, foundKeys.length, puzzle.words.length),
    },
    status === "completed",
    foundKeys.length > 0,
  );

  const judge = useCallback(
    (path: CellCoord[]) => {
      if (status !== "in_progress") return null;
      startAnalytics();
      const verdict = judgeTrail(puzzle, foundRef.current, path);
      if (verdict.kind === "found") {
        const next = [...foundRef.current, verdict.wordKey];
        foundRef.current = next;
        setFoundKeys(next);
        if (next.length === puzzle.words.length) setStatus("completed");

        flash(path);
        vibrateOnSuccess();
      }
      return verdict;
    },
    [puzzle, status, flash, startAnalytics, setFoundKeys, setStatus],
  );

  const trail = useStrandsTrail({
    dimensions: puzzle.dimensions,
    grid: puzzle.grid,
    playing: status === "in_progress",
    judge,
  });

  const foundCellsMap = useMemo(
    () => foundCellColors(puzzle, foundKeys),
    [puzzle, foundKeys],
  );
  const spangramKeys = useMemo(() => spangramCellKeys(puzzle), [puzzle]);
  const spangramFound = isSpangramFound(puzzle, foundKeys);

  const wordName = useCallback(
    (key: string) => {
      const word = puzzle.words.find((entry) => strandsWordKey(entry) === key);
      if (!word) return key;
      return word.labels[locale] || word.labels.en;
    },
    [puzzle, locale],
  );

  const giveUp = useCallback(() => {
    if (status !== "in_progress") return;
    startAnalytics();
    trail.clear();
    setStatus("completed");
  }, [trail, status, startAnalytics, setStatus]);

  return {
    foundKeys,
    elapsedSeconds,
    status,
    foundCellsMap,
    spangramKeys,
    spangramFound,
    justAcceptedKeys,
    wordName,
    focusedCell: trail.focusedCell,
    path: trail.path,
    activeLetters: trail.activeLetters,
    lastCheck: trail.lastCheck,
    handleCellPointerDown: whilePlaying(status, trail.handleCellPointerDown),
    handleCellPointerEnter: whilePlaying(status, trail.handleCellPointerEnter),
    handleCellPointerUp: whilePlaying(status, trail.handleCellPointerUp),
    handleKeyDown: whilePlaying(status, trail.handleKeyDown),
    confirmTrail: whilePlaying(status, trail.confirm),
    cancelTrail: whilePlaying(status, trail.cancel),
    giveUp,
  };
}
