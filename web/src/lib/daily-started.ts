import { getLocalStorageItem, setLocalStorageItem } from "./local-storage";
import { ALL_GAME_IDS, type GameId } from "./player-stats";

export const DAILY_STARTED_STORAGE_KEY = "kpop-daily-started-v1";

export const DAILY_STARTED_EVENT = "kpop-daily-started";

interface DailyStartedRecord {
  date: string;
  games: GameId[];
}

function readRecord(): DailyStartedRecord | null {
  const raw = getLocalStorageItem(DAILY_STARTED_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const { date, games } = parsed as Record<string, unknown>;
    if (typeof date !== "string" || !Array.isArray(games)) return null;
    return { date, games: games.filter((game): game is GameId => ALL_GAME_IDS.includes(game as GameId)) };
  } catch {
    return null;
  }
}

export function startedDailyGames(today: string): Set<GameId> {
  const record = readRecord();
  return new Set(record?.date === today ? record.games : []);
}

export function markDailyGameStarted(game: GameId, today: string): void {
  const started = startedDailyGames(today);
  if (started.has(game)) return;
  started.add(game);
  const stored = setLocalStorageItem(DAILY_STARTED_STORAGE_KEY, JSON.stringify({ date: today, games: [...started] }));
  if (stored && typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(DAILY_STARTED_EVENT, { detail: game }));
  }
}
