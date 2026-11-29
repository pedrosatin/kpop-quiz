import { useEffect, useState } from "preact/hooks";
import { dailyReferenceDate } from "../../data/daily-artifact";
import { getMessages } from "../../i18n/registry";
import { connectionsArchiveDayPath, isArchivedDay } from "../../lib/connections-archive";
import { dailyChallengeNumber } from "../../lib/daily-challenge";
import { formatCalendarDate } from "../../lib/format-date";
import type { Locale } from "../../lib/quiz-types";

/**
 * The days of the Connections archive, newest first. The build renders every
 * dated board it found; once mounted, the list drops the day that is still
 * today in Sao Paulo (and any later one), which stays on the game page.
 */
export function ConnectionsArchiveList({ dates, locale }: { dates: readonly string[]; locale: Locale }) {
  const messages = getMessages(locale);
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => setToday(dailyReferenceDate()), []);
  const shown = today === null ? dates : dates.filter((date) => isArchivedDay(date, today));
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");

  if (shown.length === 0) {
    return <p class="connections-archive-empty" data-testid="archive-empty">{messages.connectionsArchive.empty}</p>;
  }
  return (
    <ol class="connections-archive-list" data-testid="archive-list" aria-label={messages.connectionsArchive.listLabel}>
      {shown.map((date) => (
        <li key={date}>
          <a href={`${base}${connectionsArchiveDayPath(date, locale)}`} data-date={date}>
            {messages.connectionsArchive.entry(dailyChallengeNumber("connections", date), formatCalendarDate(date, locale))}
          </a>
        </li>
      ))}
    </ol>
  );
}
