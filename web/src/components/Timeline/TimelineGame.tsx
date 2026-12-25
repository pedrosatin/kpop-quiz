import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/timeline.css";
import { getMessages } from "../../i18n/registry";
import { QuizState } from "../Quiz/QuizState";
import { TimelineArtifactError, loadTimelineArchivePuzzle, loadTimelinePuzzle } from "../../data/timeline-loader";
import { TimelineGameContent } from "./TimelineGameContent";
import type { TimelineGameProps } from "./types";
import { assertNever } from "../../lib/guards";
import { useDailyBoard } from "../../lib/use-daily-board";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";
import { SkeletonBars, SkeletonRegion } from "../Skeleton/Skeleton";

export function TimelineGame({
  locale,
  baseUrl,
  messages: propMessages,
  puzzle: initialPuzzle,
  archiveDate,
}: TimelineGameProps) {
  const messages = propMessages ?? getMessages(locale);
  const { state, reload } = useDailyBoard({
    initialBoard: initialPuzzle,
    archiveDate,
    baseUrl,
    loadDaily: loadTimelinePuzzle,
    loadArchive: loadTimelineArchivePuzzle,
    ErrorType: TimelineArtifactError,
  });

  switch (state.status) {
    case "loading":
      return (
        <section
          id="timeline"
          tabIndex={-1}
          class="game-card game-card--wide state timeline-loading"
          aria-live="polite"
          aria-busy="true"
        >
          <SkeletonRegion label={messages.loading}>
            <div class="timeline-skeleton-list">
              <SkeletonBars count={5} class="timeline-skeleton-card" />
            </div>
          </SkeletonRegion>
        </section>
      );
    case "today":
      return (
        <div id="timeline" tabIndex={-1}>
          <ArchiveTodayNotice game="timeline" locale={locale} />
        </div>
      );
    case "error": {
      const errorMsg = state.kind === "missing" ? messages.artifactMissing : messages.loadError;
      return (
        <div id="timeline" tabIndex={-1}>
          <QuizState message={errorMsg} actionLabel={messages.retry} onAction={reload} wide errorKind={state.kind} />
        </div>
      );
    }
    case "ready":
      return (
        <>
          {archiveDate ? null : <StaleDailyNotice board={state.board} locale={locale} />}
          <TimelineGameContent
            puzzle={state.board}
            locale={locale}
            archive={Boolean(archiveDate)}
          />
        </>
      );
    default:
      return assertNever(state);
  }
}

export type { TimelineGameProps };
