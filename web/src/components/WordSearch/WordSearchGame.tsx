import { useSkipTarget } from "../../lib/use-skip-target";
import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/word-search.css";
import {
  WordSearchArtifactError,
  loadWordSearchArchivePuzzle,
  loadWordSearchPuzzle,
} from "../../data/word-search-loader";
import { WordSearchGameContent } from "./WordSearchGameContent";
import { getMessages } from "../../i18n/registry";
import { assertNever } from "../../lib/guards";
import { useDailyBoard } from "../../lib/use-daily-board";
import type { WordSearchGameProps } from "./types";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";
import { SkeletonLetterGrid, SkeletonRegion } from "../Skeleton/Skeleton";

function WordSearchLoading({ label }: { label: string }) {
  return (
    <section
      id="word-search"
      aria-live="polite"
      aria-busy="true"
      class="game-card game-card--wide state word-search-state word-search-loading"
    >
      <SkeletonRegion label={label}>
        <SkeletonLetterGrid size={12} cellClass="word-search-skeleton-cell" />
      </SkeletonRegion>
    </section>
  );
}

export function WordSearchGame({
  puzzle: initialPuzzle,
  locale,
  baseUrl,
  daily = true,
  shareUrl,
  headingLevel = 2,
  archiveDate,
}: WordSearchGameProps) {
  useSkipTarget("word-search");
  const t = getMessages(locale).wordSearch;
  const { state, reload } = useDailyBoard({
    initialBoard: initialPuzzle,
    archiveDate,
    baseUrl,
    loadDaily: loadWordSearchPuzzle,
    loadArchive: loadWordSearchArchivePuzzle,
    ErrorType: WordSearchArtifactError,
  });

  switch (state.status) {
    case "loading":
      return <WordSearchLoading label={t.loading} />;
    case "today":
      return (
        <div id="word-search">
          <ArchiveTodayNotice game="wordSearch" locale={locale} />
        </div>
      );
    case "error": {
      const errorMsg = state.kind === "missing" ? t.artifactMissing : t.loadError;
      return (
        <section
          id="word-search"
          class="game-card game-card--wide state word-search-state"
          data-testid="game-missing"
          data-error-kind={state.kind}
        >
          <p class="state-error">{errorMsg}</p>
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
          <WordSearchGameContent
            puzzle={state.board}
            locale={locale}
            daily={daily}
            archive={archive}
            headingLevel={headingLevel}
            {...(shareUrl !== undefined ? { shareUrl } : {})}
          />
        </>
      );
    }
    default:
      return assertNever(state);
  }
}
