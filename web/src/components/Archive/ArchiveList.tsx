import { useEffect, useState } from "preact/hooks";
import { dailyReferenceDate } from "../../data/daily-artifact";
import { getMessages } from "../../i18n/registry";
import {
  archiveDayPath,
  isArchivedDay,
  type ArchiveGame,
} from "../../lib/daily-archive";
import { dailyChallengeNumber } from "../../lib/daily-challenge";
import { formatCalendarDate } from "../../lib/format-date";
import type { Locale } from "../../lib/quiz-types";

/**
 * The days of a game's archive, newest first. The build renders the days
 * before `builtOn`, its own day in Sao Paulo; once mounted, the list recounts
 * from the visitor's today, so the day that is still today (and any later one)
 * stays on the game page.
 */
export function ArchiveList({
  game,
  dates,
  locale,
  builtOn = null,
}: {
  game: ArchiveGame;
  dates: readonly string[];
  locale: Locale;
  builtOn?: string | null;
}) {
  const messages = getMessages(locale);
  const [today, setToday] = useState<string | null>(builtOn);
  useEffect(() => setToday(dailyReferenceDate()), []);
  const shown = today === null ? dates : dates.filter((date) => isArchivedDay(date, today));
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");

  if (shown.length === 0) {
    return (
      <p class="game-archive-empty" data-testid="archive-empty">
        {messages.gameArchive.empty}
      </p>
    );
  }
  return (
    <ol class="game-archive-list" data-testid="archive-list" aria-label={messages.gameArchive.listLabel}>
      {shown.map((date) => (
        <li key={date}>
          <a href={`${base}${archiveDayPath(game, date, locale)}`} data-date={date}>
            {messages.gameArchive.entry(dailyChallengeNumber(game, date), formatCalendarDate(date, locale))}
          </a>
        </li>
      ))}
    </ol>
  );
}
