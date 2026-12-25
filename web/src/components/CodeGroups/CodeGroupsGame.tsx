import type { Locale } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import {
  CodeGroupsArtifactError,
  loadCodeGroupsArchivePuzzle,
  loadCodeGroupsPuzzle,
} from "../../data/code-groups";
import { assertNever } from "../../lib/guards";
import { useDailyBoard } from "../../lib/use-daily-board";
import { CodeGroupsGameContent } from "./CodeGroupsGameContent";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";
import { SkeletonBar, SkeletonBars, SkeletonRegion } from "../Skeleton/Skeleton";
import "../../styles/archive.css";
import "./code-groups.css";

export function CodeGroupsGame({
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
    loadDaily: loadCodeGroupsPuzzle,
    loadArchive: loadCodeGroupsArchivePuzzle,
    ErrorType: CodeGroupsArtifactError,
  });

  switch (state.status) {
    case "loading":
      return (
        <section id="code-groups" tabIndex={-1} class="game-card game-card--wide state code-groups code-groups-loading" aria-live="polite" aria-busy="true">
          <SkeletonRegion label={messages.loading}>
            <div class="code-skeleton">
              <p class="code-hud">
                <SkeletonBar class="code-skeleton-line" />
              </p>
              <SkeletonBar class="code-skeleton-legend" />
              <div class="code-skeleton-slots">
                <SkeletonBars count={4} class="code-skeleton-slot" />
              </div>
              <div class="code-skeleton-chips">
                <SkeletonBars count={8} class="code-skeleton-chip" />
              </div>
            </div>
          </SkeletonRegion>
        </section>
      );
    case "today":
      return (
        <div id="code-groups">
          <ArchiveTodayNotice game="code" locale={locale} />
        </div>
      );
    case "error": {
      const errorMsg = state.kind === "missing" ? messages.codeArtifactMissing : messages.loadError;
      return (
        <section
          id="code-groups"
          tabIndex={-1}
          class="game-card game-card--wide state"
          data-testid="game-missing"
          aria-live="polite"
        >
          <p class="state-error">{errorMsg}</p>
          <button type="button" class="btn btn-primary" data-testid="game-retry" onClick={reload}>
            {messages.retry}
          </button>
        </section>
      );
    }
    case "ready":
      return (
        <>
          {archiveDate ? null : <StaleDailyNotice board={state.board} locale={locale} />}
          <CodeGroupsGameContent puzzle={state.board} locale={locale} messages={messages} archive={Boolean(archiveDate)} />
        </>
      );
    default:
      return assertNever(state);
  }
}
