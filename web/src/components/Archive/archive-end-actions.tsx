import type { ComponentChildren } from "preact";
import { getMessages } from "../../i18n/registry";
import { ARCHIVE_PATHS, archiveShareUrl, type ArchiveGame } from "../../lib/daily-archive";
import { seoRoute, seoShareUrl } from "../../lib/seo-routes";
import type { Locale } from "../../lib/quiz-types";
import { END_ACTION_LINK } from "../Results/EndActions";

/**
 * End-of-game pieces shared by every archived daily board: share URL, analytics
 * daily flag, DailyNext omission, "Play today" secondary, and the archive link.
 */
export function archiveEndActions(
  game: ArchiveGame,
  date: string,
  locale: Locale,
  archive: boolean,
): {
  shareUrl: string;
  analyticsDaily: "yes" | "no";
  daily: { game: ArchiveGame; referenceDate: string } | undefined;
  secondary: ComponentChildren;
  archiveLink: ComponentChildren;
} {
  const messages = getMessages(locale);
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  return {
    shareUrl: archive ? archiveShareUrl(game, date, locale) : seoShareUrl(game, locale),
    analyticsDaily: archive ? "no" : "yes",
    daily: archive ? undefined : { game, referenceDate: date },
    secondary: archive ? (
      <a class="btn btn-secondary" data-testid="archive-next" href={`${base}${seoRoute(game, locale).path}`}>
        {messages.gameArchive.playToday}
      </a>
    ) : undefined,
    archiveLink: (
      <a class={END_ACTION_LINK} href={`${base}${ARCHIVE_PATHS[game][locale]}`}>
        {archive ? messages.gameArchive.otherDays : messages.gameArchive.link}
      </a>
    ),
  };
}
