import { getMessages } from "../../i18n/registry";
import { ARCHIVE_PATHS, type ArchiveGame } from "../../lib/daily-archive";
import type { Locale } from "../../lib/quiz-types";
import { seoGameName, seoRoute } from "../../lib/seo-routes";

/** Shown when an archive day page is opened while that day is still today in Sao Paulo. */
export function ArchiveTodayNotice({ game, locale }: { game: ArchiveGame; locale: Locale }) {
  const messages = getMessages(locale);
  const gameName = seoGameName(game, messages);
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  return (
    <section class="game-card game-card--wide state game-archive-today" data-testid="archive-today">
      <p>{messages.gameArchive.todayNotice(gameName)}</p>
      <div class="game-archive-actions">
        <a class="btn btn-primary" href={`${base}${seoRoute(game, locale).path}`}>
          {messages.gameArchive.playToday}
        </a>
        <a class="btn btn-secondary" href={`${base}${ARCHIVE_PATHS[game][locale]}`}>
          {messages.gameArchive.otherDays}
        </a>
      </div>
    </section>
  );
}
