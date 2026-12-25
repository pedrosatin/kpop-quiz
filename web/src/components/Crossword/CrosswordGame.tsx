import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/crossword.css";
import {
  CrosswordArtifactError,
  type CrosswordErrorKind,
} from "../../data/crossword";
import { loadCrosswordArchivePuzzle } from "../../data/crossword-archive";
import { loadCrosswordPuzzle } from "../../data/crossword-load";
import { getMessages } from "../../i18n/registry";
import { assertNever } from "../../lib/guards";
import { useDailyBoard } from "../../lib/use-daily-board";
import type { Locale } from "../../lib/quiz-types";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { CrosswordGameContent } from "./CrosswordGameContent";
import { SkeletonBar, SkeletonBars, SkeletonRegion } from "../Skeleton/Skeleton";

/** Loads today's board and shows the loading, missing, omitted, unavailable and error states around it. */
export function CrosswordGame({
  locale,
  baseUrl,
  archiveDate,
}: {
  locale: Locale;
  baseUrl?: string;
  archiveDate?: string;
}) {
  const messages = getMessages(locale);
  const { state, reload } = useDailyBoard({
    archiveDate,
    baseUrl,
    loadDaily: loadCrosswordPuzzle,
    loadArchive: loadCrosswordArchivePuzzle,
    ErrorType: CrosswordArtifactError,
  });

  switch (state.status) {
    case "loading":
      return (
        <section id="crossword" tabIndex={-1} class="game-card game-card--wide state crossword-loading" aria-live="polite" aria-busy="true">
          <SkeletonRegion label={messages.loading}>
            <div class="crossword-skeleton">
              <SkeletonBar class="crossword-skeleton-board" />
              <div class="crossword-skeleton-clues">
                <SkeletonBars count={6} class="crossword-skeleton-clue" />
              </div>
            </div>
          </SkeletonRegion>
        </section>
      );
    case "today":
      return (
        <div id="crossword">
          <ArchiveTodayNotice game="crossword" locale={locale} />
        </div>
      );
    case "error": {
      const errorByKind: Record<CrosswordErrorKind, string> = {
        omitted: messages.crosswordOmitted,
        unavailable: messages.crosswordUnavailable,
        missing: messages.crosswordArtifactMissing,
        invalid: messages.loadError,
      };
      return (
        <section id="crossword" tabIndex={-1} class="game-card game-card--wide state" data-testid="game-missing" data-error-kind={state.kind} aria-live="polite">
          <p class="state-error">{errorByKind[state.kind]}</p>
          <button type="button" class="btn btn-primary" data-testid="game-retry" onClick={reload}>
            {messages.retry}
          </button>
        </section>
      );
    }
    case "ready":
      return <CrosswordGameContent puzzle={state.board} locale={locale} messages={messages} archive={Boolean(archiveDate)} />;
    default:
      return assertNever(state);
  }
}
