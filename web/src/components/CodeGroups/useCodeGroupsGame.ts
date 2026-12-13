import { useCallback, useEffect, useRef, useState } from "preact/hooks";
import type { CodeGroupsGuess, CodeGroupsPuzzle } from "../../data/code-groups";
import { scoreGuess } from "../../data/code-groups";
import { useGameAnalytics } from "../../lib/game-analytics";
import { isDailyBoardRound } from "../../lib/player-stats";
import type { Locale } from "../../lib/quiz-types";
import { clearCodeGroupsSave, loadCodeGroupsSave, storeCodeGroupsSave } from "./code-groups-save";
import {
  EMPTY_SELECTION,
  guessEndsRound,
  guessRejection,
  hasRoundProgress,
  isRoundFinished,
  isRoundWon,
  isSelectionComplete,
  pickSymbol,
  roundOutcome,
  startingHistory,
  startingSelection,
  withSlot,
  type CodeGroupsFeedback,
} from "./code-groups-state";

export function codeGroupsMatchId(puzzle: CodeGroupsPuzzle): string {
  return `code-${puzzle.puzzle_id}`;
}

export interface UseCodeGroupsGame {
  selection: string[];
  history: CodeGroupsGuess[];
  /** Whether every slot holds a distinct symbol. */
  selectionComplete: boolean;
  won: boolean;
  gaveUp: boolean;
  finished: boolean;
  selectValue: (index: number, qid: string) => void;
  pickGroup: (qid: string) => void;
  clearSlot: (index: number) => void;
  lastPick: { kind: "placed" | "removed"; qid: string; index: number; n: number } | null;
  submit: () => void;
  giveUp: () => void;
  restart: () => void;
  /** String keys or composed messages for the live region; set on rejections and guesses. */
  feedback: CodeGroupsFeedback;
}

export function useCodeGroupsGame(puzzle: CodeGroupsPuzzle, locale: Locale, archive = false): UseCodeGroupsGame {
  const initialSave = useRef(loadCodeGroupsSave(puzzle, archive));

  const [selection, setSelection] = useState<string[]>(() => startingSelection(initialSave.current?.selection));
  const [history, setHistory] = useState<CodeGroupsGuess[]>(
    () => startingHistory(puzzle, initialSave.current?.history),
  );
  const [gaveUp, setGaveUp] = useState(() => initialSave.current?.gave_up === true);
  const [feedback, setFeedback] = useState<CodeGroupsFeedback>(null);
  const [lastPick, setLastPick] = useState<UseCodeGroupsGame["lastPick"]>(null);
  const picks = useRef(0);

  const submitLocked = useRef(false);
  useEffect(() => { submitLocked.current = false; }, [history, selection]);

  const won = isRoundWon(history);
  const finished = isRoundFinished(puzzle, history, gaveUp);
  const { start: startAnalytics, reset: resetAnalytics } = useGameAnalytics(
    {
      game: "code",
      locale,
      isDaily: () => !archive && isDailyBoardRound("code", puzzle, codeGroupsMatchId(puzzle)),
      outcome: roundOutcome(won, finished, gaveUp),
    },
    finished,
    history.length > 0,
  );

  useEffect(() => {
    if (!hasRoundProgress(history, selection, gaveUp)) return;
    storeCodeGroupsSave(
      puzzle,
      { history: history.map((guess) => guess.ids), selection, ...(gaveUp ? { gave_up: true as const } : {}) },
      archive,
    );
  }, [puzzle, history, selection, gaveUp, archive]);

  const selectValue = useCallback(
    (index: number, qid: string) => {
      if (finished) return;
      startAnalytics();
      setFeedback(null);
      setSelection((prev) => withSlot(prev, index, qid));
    },
    [finished, startAnalytics],
  );

  const pickGroup = useCallback(
    (qid: string) => {
      if (finished) return;
      const pick = pickSymbol(selection, qid);
      if (pick.kind === "full") {
        setFeedback({ kind: "slotsFull" });
        return;
      }
      startAnalytics();
      setFeedback(null);
      setSelection(pick.selection);
      setLastPick({ kind: pick.kind, qid, index: pick.index, n: ++picks.current });
    },
    [finished, selection, startAnalytics],
  );

  const clearSlot = useCallback(
    (index: number) => {
      const qid = selection[index];
      if (finished || !qid) return;
      setFeedback(null);
      setSelection((prev) => withSlot(prev, index, ""));
      setLastPick({ kind: "removed", qid, index, n: ++picks.current });
    },
    [finished, selection],
  );

  const submit = useCallback(() => {
    if (finished || submitLocked.current) return;
    const rejection = guessRejection(history, selection);
    if (rejection) {
      setFeedback({ kind: rejection });
      return;
    }
    startAnalytics();
    submitLocked.current = true;
    const guess = scoreGuess(puzzle, selection);
    setFeedback({ kind: "attempt", attempt: guess });
    setHistory((prev) => [...prev, guess]);
    if (guessEndsRound(puzzle, guess, history.length)) setSelection([...EMPTY_SELECTION]);
  }, [finished, history, puzzle, selection, startAnalytics]);

  const giveUp = useCallback(() => {
    if (finished) return;
    startAnalytics();
    setFeedback(null);
    setSelection([...EMPTY_SELECTION]);
    setGaveUp(true);
  }, [finished, startAnalytics]);

  const restart = useCallback(() => {
    submitLocked.current = false;
    resetAnalytics();
    clearCodeGroupsSave(puzzle, archive);
    setHistory([]);
    setGaveUp(false);
    setSelection([...EMPTY_SELECTION]);
    setFeedback(null);
  }, [puzzle, archive, resetAnalytics]);

  return {
    selection,
    history,
    selectionComplete: isSelectionComplete(selection),
    won,
    gaveUp,
    finished,
    selectValue,
    pickGroup,
    clearSlot,
    lastPick,
    submit,
    giveUp,
    restart,
    feedback,
  };
}
