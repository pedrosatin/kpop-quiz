import { dailyReferenceDate } from "../data/daily-artifact";
import { isDailyMatchRecorded, type GameId } from "./player-stats";
import type { Locale } from "./quiz-types";
import type { SeoRouteKey } from "../i18n/catalog";
import { seoAbsoluteUrl, seoShareCampaign } from "./seo-routes";
import type { SitemapRoute } from "./sitemap";
import type { DailyRound } from "./use-record-daily-match";

/**
 * Daily board games that keep a dated copy for the archive of past days
 * (ADR 055). Map is refreshed monthly outside the daily runner; Quiz sessions
 * are not single-board archives. `grid-publication` / `crossword-publication`
 * are identity records, not the boards served here.
 */
export const ARCHIVE_GAMES = [
  "grid",
  "connections",
  "nameGuess",
  "wordSearch",
  "timeline",
  "code",
  "crossword",
  "strands",
] as const satisfies readonly SeoRouteKey[];

export type ArchiveGame = (typeof ARCHIVE_GAMES)[number];

/** Artifact basename prefix and player-stats id for each archive game. */
export const ARCHIVE_GAME_META: Readonly<
  Record<ArchiveGame, { prefix: string; gameId: GameId; css: string }>
> = {
  grid: { prefix: "grid", gameId: "grid", css: "grid.css" },
  connections: { prefix: "connections", gameId: "connections", css: "connections.css" },
  nameGuess: { prefix: "name-guess", gameId: "name-guess", css: "name-guess.css" },
  wordSearch: { prefix: "word-search", gameId: "word-search", css: "word-search.css" },
  timeline: { prefix: "timeline", gameId: "timeline", css: "timeline.css" },
  code: { prefix: "code-groups", gameId: "code", css: "code-groups" },
  crossword: { prefix: "crossword", gameId: "crossword", css: "crossword.css" },
  strands: { prefix: "strands", gameId: "strands", css: "strands.css" },
};

/** Indexable archive list path per game and locale. */
export const ARCHIVE_PATHS: Readonly<Record<ArchiveGame, Readonly<Record<Locale, string>>>> = {
  grid: { "pt-BR": "/pt-br/grid/arquivo/", en: "/en/grid/archive/" },
  connections: { "pt-BR": "/pt-br/conexoes/arquivo/", en: "/en/connections/archive/" },
  nameGuess: { "pt-BR": "/pt-br/adivinhe/arquivo/", en: "/en/guess/archive/" },
  wordSearch: { "pt-BR": "/pt-br/caca-palavras/arquivo/", en: "/en/word-search/archive/" },
  timeline: { "pt-BR": "/pt-br/linha-do-tempo/arquivo/", en: "/en/timeline/archive/" },
  code: { "pt-BR": "/pt-br/codigo/arquivo/", en: "/en/code/archive/" },
  crossword: { "pt-BR": "/pt-br/cruzadinha/arquivo/", en: "/en/crossword/archive/" },
  strands: { "pt-BR": "/pt-br/palavras-conectadas/arquivo/", en: "/en/strands/archive/" },
};

/** Every archive list page, paired by language, for the sitemap. */
export const ARCHIVE_SITEMAP_ROUTES: readonly SitemapRoute[] = ARCHIVE_GAMES.flatMap((game) => [
  { locale: "pt-BR", path: ARCHIVE_PATHS[game]["pt-BR"], alternatePath: ARCHIVE_PATHS[game].en },
  { locale: "en", path: ARCHIVE_PATHS[game].en, alternatePath: ARCHIVE_PATHS[game]["pt-BR"] },
]);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function checkedDate(date: string): string {
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  if (!ISO_DATE.test(date) || !Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date) {
    throw new Error(`invalid archive date: ${date}`);
  }
  return date;
}

function archiveFilePattern(game: ArchiveGame): RegExp {
  const prefix = ARCHIVE_GAME_META[game].prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^${prefix}\\.(\\d{4}-\\d{2}-\\d{2})\\.json$`);
}

/** Name of the dated board the cron keeps for a day (`<prefix>.<date>.json`). */
export function archiveFilename(game: ArchiveGame, date: string): string {
  return `${ARCHIVE_GAME_META[game].prefix}.${checkedDate(date)}.json`;
}

/** Site path of one archived day, e.g. `/pt-br/conexoes/arquivo/2026-11-28/`. */
export function archiveDayPath(game: ArchiveGame, date: string, locale: Locale): string {
  return `${ARCHIVE_PATHS[game][locale]}${checkedDate(date)}/`;
}

/** Share link of an archived day: the day's own page, with the game's share campaign. */
export function archiveShareUrl(game: ArchiveGame, date: string, locale: Locale): string {
  const params = new URLSearchParams({ s: seoShareCampaign(game) });
  return `${seoAbsoluteUrl(archiveDayPath(game, date, locale))}?${params}`;
}

/** Dates of the dated boards among file names, newest first, without repeats. */
export function archiveDates(game: ArchiveGame, names: Iterable<string>): string[] {
  const pattern = archiveFilePattern(game);
  const dates = new Set<string>();
  for (const name of names) {
    const match = pattern.exec(name);
    if (!match) continue;
    try {
      dates.add(checkedDate(match[1]!));
    } catch {
    }
  }
  return [...dates].sort().reverse();
}

/** Whether a day belongs to the archive: it is over in Sao Paulo. Today and later stay on the game page. */
export function isArchivedDay(date: string, today: string = dailyReferenceDate()): boolean {
  return date < today;
}

/**
 * The round of an archived day: free play, counted once under `archive-<date>`,
 * never with a date, so the streaks, the grace day and the daily set stay as
 * they are. Null when the date was already counted as the daily match: the
 * same board does not count twice.
 */
export function archiveRound(game: ArchiveGame, date: string, legacyMatchId: string): DailyRound | null {
  if (isDailyMatchRecorded(ARCHIVE_GAME_META[game].gameId, date, legacyMatchId)) return null;
  return { matchId: `archive-${date}` };
}
