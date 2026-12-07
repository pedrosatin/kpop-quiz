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
        <section id="code-groups" tabIndex={-1} class="game-card game-card--wide state code-groups-loading" aria-live="polite" aria-busy="true">
          <span class="loader" aria-hidden="true" />
          <p class="text-muted">{messages.loading}</p>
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
          <button type="button" class="btn btn-primary" data-testid="game-retry" onClick={() => { void reload(); }}>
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
