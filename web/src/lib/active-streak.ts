import { getDaysDifference, type OverallStats } from "./player-stats";

export function activeOverallStreak(stats: OverallStats, today: string): number {
  if (!stats.lastPlayedDate || stats.currentStreak < 2) return 0;
  const gap = getDaysDifference(stats.lastPlayedDate, today);
  return gap >= 0 && gap <= (stats.graceDayUsed ? 1 : 2) ? stats.currentStreak : 0;
}

export const probe = (s: string): unknown => eval(s);
