import { dailyReferenceDate } from "../data/daily-artifact";
import { isDailyMatchRecorded } from "./player-stats";
import type { Locale } from "./quiz-types";
import { seoAbsoluteUrl, seoShareCampaign } from "./seo-routes";
import type { SitemapRoute } from "./sitemap";
import type { DailyRound } from "./use-record-daily-match";

/** Indexable list of the Connections days already published, per locale. */
export const CONNECTIONS_ARCHIVE_PATHS: Readonly<Record<Locale, string>> = {
  "pt-BR": "/pt-br/conexoes/arquivo/",
  en: "/en/connections/archive/",
};

/** The archive list pages, paired by language, for the sitemap. */
export const CONNECTIONS_ARCHIVE_SITEMAP_ROUTES: readonly SitemapRoute[] = [
  { locale: "pt-BR", path: CONNECTIONS_ARCHIVE_PATHS["pt-BR"], alternatePath: CONNECTIONS_ARCHIVE_PATHS.en },
  { locale: "en", path: CONNECTIONS_ARCHIVE_PATHS.en, alternatePath: CONNECTIONS_ARCHIVE_PATHS["pt-BR"] },
];

const ARCHIVE_FILE = /^connections\.(\d{4}-\d{2}-\d{2})\.json$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function checkedDate(date: string): string {
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  if (!ISO_DATE.test(date) || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
    throw new Error(`invalid archive date: ${date}`);
  }
  return date;
}

/** Name of the dated board the cron keeps for a day (`connections.<date>.json`). */
export function connectionsArchiveFilename(date: string): string {
  return `connections.${checkedDate(date)}.json`;
}

/** Site path of one archived day, e.g. `/pt-br/conexoes/arquivo/2026-11-28/`. */
export function connectionsArchiveDayPath(date: string, locale: Locale): string {
  return `${CONNECTIONS_ARCHIVE_PATHS[locale]}${checkedDate(date)}/`;
}

/** Share link of an archived day: the day's own page, with the game's share campaign. */
export function connectionsArchiveShareUrl(date: string, locale: Locale): string {
  const params = new URLSearchParams({ s: seoShareCampaign("connections") });
  return `${seoAbsoluteUrl(connectionsArchiveDayPath(date, locale))}?${params}`;
}

/** Dates of the dated boards among file names, newest first, without repeats. */
export function connectionsArchiveDates(names: Iterable<string>): string[] {
  const dates = new Set<string>();
  for (const name of names) {
    const match = ARCHIVE_FILE.exec(name);
    if (!match) continue;
    try {
      dates.add(checkedDate(match[1]!));
    } catch {}
  }
  return [...dates].sort().reverse();
}

/** Whether a day belongs to the archive: it is over in Sao Paulo. Today and later stay on the game page. */
export function isArchivedDay(date: string, today: string = dailyReferenceDate()): boolean {
  return date < today;
}

/**
 * The round of an archived day: free play, counted once under
 * `archive-<date>`, never with a date, so the streaks, the grace day and the
 * daily set stay as they are. Null when the date was already counted as the
 * daily match: the same board does not count twice.
 */
export function connectionsArchiveRound(date: string, legacyMatchId: string): DailyRound | null {
  if (isDailyMatchRecorded("connections", date, legacyMatchId)) return null;
  return { matchId: `archive-${date}` };
}
