import type { CodeGroupsGuess, CodeGroupsPuzzle } from "../../data/code-groups";
import { scoreGuess } from "../../data/code-groups";
import type { GameOutcome } from "../../lib/game-analytics";

export const EMPTY_SELECTION = ["", "", "", ""] as const;

/** Why a guess or a pick was refused without spending an attempt. */
export type CodeGroupsRejection = "chooseAll" | "chooseDistinct" | "alreadyGuessed" | "slotsFull";

/** The last rejection or guess, shown in the live region. */
export type CodeGroupsFeedback = { kind: CodeGroupsRejection | "attempt"; attempt?: CodeGroupsGuess } | null;

/** The slots a round opens with: the saved pick, or empty slots when the save picked nothing. */
export function startingSelection(saved: readonly string[] | undefined): string[] {
  return saved && saved.some((id) => id !== "") ? [...saved] : [...EMPTY_SELECTION];
}

/** The saved guesses scored again against the secret, so a save never carries its own counts. */
export function startingHistory(puzzle: CodeGroupsPuzzle, saved: readonly string[][] | undefined): CodeGroupsGuess[] {
  return saved?.map((ids) => scoreGuess(puzzle, ids)) ?? [];
}

export function isRoundWon(history: readonly CodeGroupsGuess[]): boolean {
  return history.at(-1)?.exact === 4;
}

/** The round ends with the code, out of attempts or when the player gives up. */
export function isRoundFinished(puzzle: CodeGroupsPuzzle, history: readonly CodeGroupsGuess[], gaveUp = false): boolean {
  return gaveUp || isRoundWon(history) || history.length === puzzle.max_attempts;
}

export function roundOutcome(won: boolean, finished: boolean, gaveUp = false): GameOutcome | null {
  if (!finished) return null;
  if (won) return "win";
  return gaveUp ? "give_up" : "loss";
}

/** Whether the round has anything to save: a guess sent, a slot picked or a give-up. */
export function hasRoundProgress(history: readonly CodeGroupsGuess[], selection: readonly string[], gaveUp = false): boolean {
  return gaveUp || history.length > 0 || selection.some((id) => id !== "");
}

/** `selection` with slot `index` holding `qid`. */
export function withSlot(selection: readonly string[], index: number, qid: string): string[] {
  const next = [...selection];
  next[index] = qid;
  return next;
}

export type CodeGroupsPick =
  | { kind: "placed"; selection: string[]; index: number }
  | { kind: "removed"; selection: string[]; index: number }
  | { kind: "full" };

export function pickSymbol(selection: readonly string[], qid: string): CodeGroupsPick {
  const at = selection.indexOf(qid);
  if (at !== -1) return { kind: "removed", selection: withSlot(selection, at, ""), index: at };
  const empty = selection.indexOf("");
  if (empty === -1) return { kind: "full" };
  return { kind: "placed", selection: withSlot(selection, empty, qid), index: empty };
}

/** Whether `selection` repeats, in the same order, a guess already sent. */
export function isRepeatedGuess(history: readonly CodeGroupsGuess[], selection: readonly string[]): boolean {
  return history.some((guess) => guess.ids.every((id, index) => id === selection[index]));
}

/** Whether every slot holds a distinct symbol. */
export function isSelectionComplete(selection: readonly string[]): boolean {
  return selection.every((id) => id) && new Set(selection).size === 4;
}

/**
 * Why `selection` cannot be sent, checked in this order: an empty slot, a
 * repeated group, then a guess already sent, since it cannot tell anything new.
 * Null when the guess may spend an attempt.
 */
export function guessRejection(history: readonly CodeGroupsGuess[], selection: readonly string[]): CodeGroupsRejection | null {
  if (selection.some((id) => !id)) return "chooseAll";
  if (new Set(selection).size !== 4) return "chooseDistinct";
  if (isRepeatedGuess(history, selection)) return "alreadyGuessed";
  return null;
}

/** Whether `guess`, sent after `sentBefore` guesses, ends the round. */
export function guessEndsRound(puzzle: CodeGroupsPuzzle, guess: CodeGroupsGuess, sentBefore: number): boolean {
  return guess.exact === 4 || sentBefore + 1 === puzzle.max_attempts;
}
