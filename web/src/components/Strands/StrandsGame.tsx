import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/word-search.css";
import "../../styles/games/strands.css";
import {
  StrandsArtifactError,
  type StrandsArtifactKind,
  loadStrandsArchivePuzzle,
  loadStrandsPuzzle,
} from "../../data/strands-loader";
import { getMessages } from "../../i18n/registry";
import { assertNever } from "../../lib/guards";
import { useDailyBoard } from "../../lib/use-daily-board";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";
import { StrandsGameContent } from "./StrandsGameContent";
import type { StrandsGameProps } from "./types";

/**
 * Loads today's Strands board and shows loading, missing, incompatible,
 * offline and invalid states around it.
 */
export function StrandsGame({
  puzzle: initialPuzzle,
  locale,
  baseUrl,
  daily = true,
  headingLevel = 2,
  archiveDate,
}: StrandsGameProps) {
  const t = getMessages(locale).strands;
  const { state, reload } = useDailyBoard({
    initialBoard: initialPuzzle,
    archiveDate,
    baseUrl,
    loadDaily: loadStrandsPuzzle,
    loadArchive: loadStrandsArchivePuzzle,
    ErrorType: StrandsArtifactError,
  });

  switch (state.status) {
    case "loading":
      return (
        <section
          id="strands"
          tabIndex={-1}
          aria-live="polite"
          aria-busy="true"
          class="game-card game-card--wide state strands-state strands-loading"
          data-testid="strands-loading"
        >
          <span class="loader" aria-hidden="true" />
          <p class="loading-message">{t.loading}</p>
        </section>
      );
    case "today":
      return (
        <div id="strands">
          <ArchiveTodayNotice game="strands" locale={locale} />
        </div>
      );
    case "error": {
      const errorByKind: Record<StrandsArtifactKind, string> = {
        missing: t.artifactMissing,
        offline: t.offline,
        incompatible: t.incompatibleVersion,
        invalid: t.loadError,
      };
      return (
        <section
          id="strands"
          tabIndex={-1}
          class="game-card game-card--wide state strands-state"
          data-testid="game-missing"
          data-error-kind={state.kind}
        >
          <p class="state-error">{errorByKind[state.kind]}</p>
          <button
            type="button"
            onClick={reload}
            class="btn btn-primary"
            data-testid="game-retry"
          >
            {t.retry}
          </button>
        </section>
      );
    }
    case "ready": {
      const archive = Boolean(archiveDate);
      return (
        <>
          {daily && !archive ? <StaleDailyNotice board={state.board} locale={locale} /> : null}
          <StrandsGameContent
            puzzle={state.board}
            locale={locale}
            daily={daily}
            archive={archive}
            headingLevel={headingLevel}
          />
        </>
      );
    }
    default:
      return assertNever(state);
  }
}
