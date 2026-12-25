import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/connections.css";
import { getMessages } from "../../i18n/registry";
import { QuizState } from "../Quiz/QuizState";
import {
  ConnectionsArtifactError,
  loadConnectionsArchivePuzzle,
  loadConnectionsPuzzle,
} from "../../data/connections-loader";
import { assertNever } from "../../lib/guards";
import { useDailyBoard } from "../../lib/use-daily-board";
import type { ConnectionsGameProps } from "./types";
import { ConnectionsGameContent, SUBMIT_GUARD_MS } from "./ConnectionsGameContent";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";
import { SkeletonBars, SkeletonRegion } from "../Skeleton/Skeleton";

export { SUBMIT_GUARD_MS };

export function ConnectionsGame({
  locale,
  baseUrl,
  messages: propMessages,
  puzzle: initialPuzzle,
  archiveDate,
}: ConnectionsGameProps) {
  const messages = propMessages ?? getMessages(locale);
  const { state, reload } = useDailyBoard({
    initialBoard: initialPuzzle,
    archiveDate,
    baseUrl,
    loadDaily: loadConnectionsPuzzle,
    loadArchive: loadConnectionsArchivePuzzle,
    ErrorType: ConnectionsArtifactError,
  });

  switch (state.status) {
    case "loading":
      return (
        <section
          id="connections"
          tabIndex={-1}
          class="game-card game-card--wide state connections-loading"
          aria-live="polite"
          aria-busy="true"
        >
          <SkeletonRegion label={messages.loading}>
            <div class="connections-skeleton-grid">
              <SkeletonBars count={16} class="connections-skeleton-tile" />
            </div>
          </SkeletonRegion>
        </section>
      );
    case "today":
      return (
        <div id="connections" tabIndex={-1}>
          <ArchiveTodayNotice game="connections" locale={locale} />
        </div>
      );
    case "error": {
      const errorMsg = state.kind === "missing" ? messages.artifactMissing : messages.loadError;
      return (
        <div id="connections" tabIndex={-1}>
          <QuizState message={errorMsg} actionLabel={messages.retry} onAction={reload} wide errorKind={state.kind} />
        </div>
      );
    }
    case "ready":
      return (
        <>
          {archiveDate ? null : <StaleDailyNotice board={state.board} locale={locale} />}
          <ConnectionsGameContent
            puzzle={state.board}
            locale={locale}
            messages={messages}
            onReload={reload}
            archive={Boolean(archiveDate)}
          />
        </>
      );
    default:
      return assertNever(state);
  }
}
