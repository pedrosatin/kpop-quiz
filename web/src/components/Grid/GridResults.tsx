import { photocardOutcome } from "../Results/photocard-outcome";
import type { Ref } from "preact";
import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import type { IntersectionGrid, Locale } from "../../lib/quiz-types";
import type {  Messages  } from "../../i18n/catalog-types";
import { cellKey, type GridCellState } from "./types";
import { GridReview } from "./GridReview";
import { seoShareUrl } from "../../lib/seo-routes";
import { withShareUrl } from "../Results/share-text";
import { archiveEndActions } from "../Archive/archive-end-actions";
import { useResultActionGuard } from "../Results/use-result-action-guard";
import { EndActions, END_ACTION_LINK } from "../Results/EndActions";
import { ResultCard } from "../Results/ResultCard";
import { SourceToggleLabel } from "../Source/SourceToggleLabel";
export { RESULT_GUARD_MS } from "../Results/use-result-action-guard";

export interface GridResultsProps {
  grid: IntersectionGrid;
  /** Publication day shown in the share header (ADR 047). */
  challengeDate: string;
  cellStates: Record<string, GridCellState>;
  guessesUsed: number;
  /** Verdict of the guess that ended the game in this visit, if any. */
  verdict?: string | null;
  /** When the game ended by give-up, the answers open revealed. */
  gaveUp?: boolean;
  onCopied?: () => void;
  onShareFailed?: () => void;
  titleRef?: Ref<HTMLHeadingElement>;
  locale: Locale;
  messages: Messages;
  archive?: boolean;
  enter?: boolean;
}

export function gridShareText(
  grid: IntersectionGrid,
  cellStates: Record<string, GridCellState>,
  guessesUsed: number,
  monochrome: boolean,
  messages: Messages,
  locale: Locale,
  challengeDate: string = grid.reference_date,
  shareUrl?: string,
): string {
  const lines: string[] = [];
  for (let r = 0; r < 3; r++) {
    let row = "";
    for (let c = 0; c < 3; c++) {
      const solved = cellStates[cellKey(r, c)]?.solved;
      row += monochrome ? (solved ? "■" : "□") : solved ? "🟩" : "🟥";
    }
    lines.push(row);
  }
  const correct = Object.values(cellStates).filter((c) => c.solved).length;
  return withShareUrl(
    `${messages.gridShareHeader(challengeDate, correct, guessesUsed)}\n${lines.join("\n")}`,
    shareUrl ?? seoShareUrl("grid", locale),
  );
}

/**
 * End of the game, shown in the action bar in place of the counters. The
 * bar keeps the verdict and the buttons; the answers and sources of every
 * cell open below them on request, so the finished board stays in view.
 */
export function GridResults({
  grid,
  challengeDate,
  cellStates,
  guessesUsed,
  verdict,
  gaveUp = false,
  onCopied,
  onShareFailed,
  titleRef,
  locale,
  messages,
  archive = false,
  enter = true,
}: GridResultsProps) {
  const [monochrome, setMonochrome] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(gaveUp);
  const titleId = useId();
  const summaryId = useId();
  const sourceId = useId();
  const source = useRef<HTMLDivElement>(null);
  const { guarded, ignoreRepeat } = useResultActionGuard();
  const end = archiveEndActions("grid", challengeDate, locale, archive);

  const openedByDefault = useRef(sourceOpen);
  useEffect(() => {
    if (!sourceOpen) return;
    if (openedByDefault.current) {
      openedByDefault.current = false;
      return;
    }
    source.current?.scrollIntoView?.({ block: "nearest" });
  }, [sourceOpen]);

  const correctCount = useMemo(
    () => Object.values(cellStates).filter((c) => c.solved).length,
    [cellStates],
  );
  const shareText = gridShareText(grid, cellStates, guessesUsed, monochrome, messages, locale, challengeDate, end.shareUrl);

  return (
    <section class="grid-result" data-testid="game-result" aria-labelledby={titleId}>
      <ResultCard
        game="grid"
        locale={locale}
        messages={messages}
        referenceDate={challengeDate}
        score={correctCount}
        total={9}
        title={messages.photocardVerdict.grid[photocardOutcome(correctCount, 9, gaveUp)]}
        titleId={titleId}
        titleRef={titleRef}
        titleClass="game-actions-title grid-result-title"
        enter={enter}
        describedBy={summaryId}
        marks={[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => Boolean(cellStates[cellKey(r, c)]?.solved)))}
      >
        <p id={summaryId} class="grid-result-summary">
          {verdict ? `${verdict} ` : ""}
          {messages.gridGameOverSummary(correctCount, guessesUsed)}
        </p>
      </ResultCard>

      <EndActions
        locale={locale}
        messages={messages}
        shareText={shareText}
        analytics={{ game: "grid", locale, daily: end.analyticsDaily }}
        report={{
          game: "grid",
          referenceDate: challengeDate,
          puzzleId: grid.grid_id,
          sources: grid.cells.flatMap((cell) => cell.evidence.map((item) => item.source_url)),
        }}
        daily={end.daily}
        secondary={end.secondary}
        links={
          <>
            <button
              type="button"
              class={END_ACTION_LINK}
              aria-expanded={sourceOpen}
              aria-controls={sourceId}
              onKeyDown={ignoreRepeat}
              onClick={guarded(() => setSourceOpen((open) => !open))}
            >
              <SourceToggleLabel open={sourceOpen} show={messages.viewSource} hide={messages.hideSource} />
            </button>
            {end.archiveLink}
          </>
        }
        guard
        onCopied={onCopied}
        onShareFailed={onShareFailed}
      />

      <label class="share-toggle grid-share-toggle">
        <input
          type="checkbox"
          checked={monochrome}
          onChange={(e) => setMonochrome((e.target as HTMLInputElement).checked)}
        />
        <span>{messages.gridHighContrastShare}</span>
      </label>

      <div ref={source} id={sourceId} class="grid-source source-panel" hidden={!sourceOpen}>
        {sourceOpen && <GridReview grid={grid} cellStates={cellStates} locale={locale} messages={messages} />}
      </div>
    </section>
  );
}
