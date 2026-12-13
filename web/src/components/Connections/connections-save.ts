import { isRecord, isStringList } from "../../lib/guards";
import { getLocalStorageItem } from "../../lib/local-storage";
import type { ConnectionsStoredState } from "./types";

function parseStoredState(value: unknown): ConnectionsStoredState | null {
  if (!isRecord(value)) return null;
  const { boardItemIds, solvedCategoryIds, guessHistory, mistakesRemaining, gameStatus } = value;
  if (!isStringList(boardItemIds) || !isStringList(solvedCategoryIds) || typeof mistakesRemaining !== "number") return null;
  if (!Array.isArray(guessHistory) || !guessHistory.every((guess) => isStringList(guess))) return null;
  if (gameStatus !== "in_progress" && gameStatus !== "won" && gameStatus !== "lost") return null;
  return { boardItemIds, solvedCategoryIds, guessHistory, mistakesRemaining, gameStatus };
}

function isConsistentSave(state: ConnectionsStoredState): boolean {
  if (state.gameStatus === "in_progress") return state.boardItemIds.length > 0;
  return state.boardItemIds.length === 0
    && (state.gameStatus !== "won" || new Set(state.solvedCategoryIds).size === 4);
}

export function loadSavedState(key: string | null): ConnectionsStoredState | null {
  if (!key) return null;
  const saved = getLocalStorageItem(key);
  if (!saved) return null;
  try {
    const parsed: unknown = JSON.parse(saved);
    const p = parseStoredState(parsed);
    return p && isConsistentSave(p) ? p : null;
  } catch {}
  return null;
}
