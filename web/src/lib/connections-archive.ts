import type { Locale } from "./quiz-types";
import type { DailyRound } from "./use-record-daily-match";
import {
  ARCHIVE_PATHS,
  archiveDates,
  archiveDayPath,
  archiveRound,
  isArchivedDay,
} from "./daily-archive";

export { isArchivedDay };

/** Indexable list of the Connections days already published, per locale. */
export const CONNECTIONS_ARCHIVE_PATHS: Readonly<Record<Locale, string>> = ARCHIVE_PATHS.connections;

/** Site path of one archived day, e.g. `/pt-br/conexoes/arquivo/2026-11-28/`. */
export function connectionsArchiveDayPath(date: string, locale: Locale): string {
  return archiveDayPath("connections", date, locale);
}

/** Dates of the dated boards among file names, newest first, without repeats. */
export function connectionsArchiveDates(names: Iterable<string>): string[] {
  return archiveDates("connections", names);
}

/**
 * The round of an archived day: free play, counted once under
 * `archive-<date>`, never with a date, so the streaks, the grace day and the
 * daily set stay as they are. Null when the date was already counted as the
 * daily match: the same board does not count twice.
 */
export function connectionsArchiveRound(date: string, legacyMatchId: string): DailyRound | null {
  return archiveRound("connections", date, legacyMatchId);
}
