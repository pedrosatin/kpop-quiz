import { dailyShareHeader } from "../../lib/daily-challenge";
import type { Ref } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import type { CrosswordPuzzle } from "../../data/crossword";
import type {  Messages  } from "../../i18n/catalog-types";
import type { Locale } from "../../lib/quiz-types";
import { seoShareUrl } from "../../lib/seo-routes";
import { withShareUrl } from "../Results/share-text";
import { archiveEndActions } from "../Archive/archive-end-actions";
import { ResultCard } from "../Results/ResultCard";
import { EndActions, END_ACTION_LINK } from "../Results/EndActions";
import { projectSite, SourceCitation } from "../Source/SourceCitation";
import { isEntrySolved, type CrosswordStatus } from "./crossword-save";
import { SourceToggleLabel } from "../Source/SourceToggleLabel";

/**
 * Spoiler-free result: the game name, the verdict and one square per word in
 * clue order (green when the word was right, white otherwise). The header
 * carries the board's date, since each day has its own board.
 */
export function generateCrosswordShareText(
  puzzle: CrosswordPuzzle,
  values: Readonly<Record<string, string>>,
  status: CrosswordStatus,
  checks: number,
  messages: Messages,
  locale: Locale,
  shareUrl?: string,
): string {
  const solved = puzzle.entries.map((entry) => status === "won" || isEntrySolved(entry, values));
  const verdict = status === "won"
    ? messages.crosswordSummaryWon(checks)
    : messages.crosswordSummaryRevealed(solved.filter(Boolean).length, puzzle.entries.length);
  const squares = solved.map((ok) => (ok ? "🟩" : "⬜")).join("");
  return withShareUrl(
    `${dailyShareHeader("crossword", messages.gameCrossword, puzzle.reference_date)}\n${verdict}\n${squares}`,
    shareUrl ?? seoShareUrl("crossword", locale),
  );
}

interface CrosswordResultProps {
  puzzle: CrosswordPuzzle;
  locale: Locale;
  messages: Messages;
  values: Readonly<Record<string, string>>;
  status: CrosswordStatus;
  checks: number;
  correctWords: number;
  titleRef?: Ref<HTMLHeadingElement>;
  onCopied: () => void;
  onShareFailed: () => void;
  archive?: boolean;
  enter?: boolean;
}

/**
 * End of the round, shown in the action bar in place of the controls: the
 * verdict and the end actions (Share, the next daily game, Show source). The
 * cited clues open below on request, so the solved grid stays in view.
 */
export function CrosswordResult({
  puzzle,
  locale,
  messages,
  values,
  status,
  checks,
  correctWords,
  titleRef,
  onCopied,
  onShareFailed,
  archive = false,
  enter = true,
}: CrosswordResultProps) {
  const [sourceOpen, setSourceOpen] = useState(false);
  const titleId = useId();
  const summaryId = useId();
  const sourceId = useId();
  const source = useRef<HTMLDivElement>(null);
  const end = archiveEndActions("crossword", puzzle.reference_date, locale, archive);
  const shareText = generateCrosswordShareText(puzzle, values, status, checks, messages, locale, end.shareUrl);
  const won = status === "won";

  useEffect(() => {
    if (sourceOpen) source.current?.scrollIntoView?.({ block: "nearest" });
  }, [sourceOpen]);

  return (
    <section class="crossword-result" data-testid="game-result" aria-labelledby={titleId}>
      <ResultCard
        game="crossword"
        locale={locale}
        messages={messages}
        referenceDate={puzzle.reference_date}
        score={won ? puzzle.entries.length : correctWords}
        total={puzzle.entries.length}
        title={messages.photocardVerdict.crossword[won ? "win" : "giveUp"]}
        titleId={titleId}
        titleRef={titleRef}
        titleClass={`game-actions-title crossword-result-title ${won ? "is-won" : "is-lost"}`}
        enter={enter}
        describedBy={summaryId}
        marks={puzzle.entries.map((entry) => won || isEntrySolved(entry, values))}
      >
        <p id={summaryId} class="crossword-result-summary">
          {won ? messages.crosswordSummaryWon(checks) : messages.crosswordSummaryRevealed(correctWords, puzzle.entries.length)}
        </p>
      </ResultCard>

      <EndActions
        locale={locale}
        messages={messages}
        shareText={shareText}
        analytics={{ game: "crossword", locale, daily: end.analyticsDaily }}
        report={{
          game: "crossword",
          referenceDate: puzzle.reference_date,
          puzzleId: puzzle.puzzle_id,
          sources: puzzle.entries.flatMap((entry) => entry.sources.map((entrySource) => entrySource.url)),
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
              onClick={() => setSourceOpen((open) => !open)}
            >
              <SourceToggleLabel open={sourceOpen} show={messages.viewSource} hide={messages.hideSource} />
            </button>
            {end.archiveLink}
          </>
        }
        guard
        fallbackRows={3}
        onCopied={onCopied}
        onShareFailed={onShareFailed}
      />

      <div ref={source} id={sourceId} class="crossword-source source-panel result-review" hidden={!sourceOpen}>
        {puzzle.entries.map((entry) => (
          <div key={entry.qid} class="crossword-source-word">
            <h3 class="crossword-source-title">{entry.canonical_name}</h3>
            <p class="crossword-source-clue">
              <strong>{messages.crosswordSourceClue}</strong> {entry.clue[locale]}
            </p>
            <ul>
              {entry.sources.map((s) => (
                <li key={s.locator}>
                  <SourceCitation
                    url={s.url} entity={entry.canonical_name}
                    revision={new URL(s.url).searchParams.get("oldid")}
                    locator={s.locator}
                    fallbackSite={projectSite(s.url, messages)}
                    messages={messages}
                    locale={locale}
                  />
                  <span class="crossword-source-snippet">“{s.snippet}”</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p class="crossword-source-license">Wikipedia · CC BY-SA 4.0 · Wikidata · CC0</p>
      </div>
    </section>
  );
}
