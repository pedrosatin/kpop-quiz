import { useSkipTarget } from "../../lib/use-skip-target";
import type { Locale } from "../../lib/quiz-types";
import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/grid.css";
import { getMessages } from "../../i18n/registry";
import type { Messages } from "../../i18n/catalog-types";
import { useGridGame } from "./useGridGame";
import { IntersectionGridContent } from "./IntersectionGridContent";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { SkeletonBars, SkeletonRegion } from "../Skeleton/Skeleton";
import { CELL_GUARD_MS, nextCellAfterGuess } from "./next-cell-after-guess";

export interface IntersectionGridProps {
  locale: Locale;
  baseUrl?: string;
  messages?: Messages;
  /** Past day from the archive: free play under `archive-<date>` (ADR 055). */
  archiveDate?: string;
}

export { CELL_GUARD_MS, nextCellAfterGuess };

function GridLoading({ label }: { label: string }) {
  return (
    <section id="grid" tabIndex={-1} class="game-card game-card--wide state grid-loading" aria-live="polite" aria-busy="true">
      <SkeletonRegion label={label}>
        <div class="grid-skeleton">
          <SkeletonBars count={16} class="grid-skeleton-cell" />
        </div>
      </SkeletonRegion>
    </section>
  );
}

export function IntersectionGrid({
  locale,
  baseUrl,
  messages: propMessages,
  archiveDate,
}: IntersectionGridProps) {
  useSkipTarget("grid");
  const messages = propMessages ?? getMessages(locale);
  const {
    grid,
    corrected,
    challengeDate,
    status,
    todayNotice,
    archive,
    errorKind,
    selectedCell,
    guessesUsed,
    maxGuesses,
    cells,
    usedEntityIds,
    uniquenessError,
    selectCell,
    closePicker,
    makeGuess,
    giveUp,
    gaveUp,
    reload,
  } = useGridGame(locale, baseUrl, archiveDate);

  if (todayNotice) {
    return (
      <div id="grid" tabIndex={-1}>
        <ArchiveTodayNotice game="grid" locale={locale} />
      </div>
    );
  }

  if (status === "loading") return <GridLoading label={messages.loading} />;

  if (status === "error" || !grid) {
    const errorMsg = errorKind === "missing" ? messages.gridDailyMissing : messages.loadError;
    return (
      <section id="grid" tabIndex={-1} class="game-card game-card--wide state" data-testid="game-missing" aria-live="polite">
        <p>{errorMsg}</p>
        <button class="btn btn-primary" type="button" data-testid="game-retry" onClick={() => { void reload(); }}>
          {messages.retry}
        </button>
      </section>
    );
  }

  return (
    <IntersectionGridContent
      grid={grid}
      corrected={corrected}
      challengeDate={challengeDate}
      locale={locale}
      messages={messages}
      status={status}
      selectedCell={selectedCell}
      guessesUsed={guessesUsed}
      maxGuesses={maxGuesses}
      cells={cells}
      usedEntityIds={usedEntityIds}
      uniquenessError={uniquenessError}
      selectCell={selectCell}
      closePicker={closePicker}
      makeGuess={makeGuess}
      giveUp={giveUp}
      gaveUp={gaveUp}
      archive={archive}
    />
  );
}
