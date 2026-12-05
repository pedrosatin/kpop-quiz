import type { RefObject } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import type { Locale, NameGuessPuzzle } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import { alignLoneLabel } from "../../lib/display-name";
import { NoBreakHyphen } from "../NoBreakHyphen";
import type { GameStatus, LetterStatus, NameGuessTranslations } from "./types";
import { withShareUrl } from "../Results/share-text";
import { archiveEndActions } from "../Archive/archive-end-actions";
import { EndActions, END_ACTION_LINK } from "../Results/EndActions";
import { ResultCard } from "../Results/ResultCard";
import { projectSite, SourceCitation } from "../Source/SourceCitation";
import { SourceToggleLabel } from "../Source/SourceToggleLabel";
export { RESULT_GUARD_MS } from "../Results/use-result-action-guard";

/** The result as text: header, one row of squares per guess, then the link. */
export function generateShareText({
  puzzle,
  feedbacks,
  won,
  attempts,
  highContrast,
  hintsUsed = 0,
  locale,
  archive = false,
}: {
  puzzle: NameGuessPuzzle;
  feedbacks: LetterStatus[][];
  won: boolean;
  attempts: number;
  highContrast: boolean;
  hintsUsed?: number;
  locale: Locale;
  archive?: boolean;
}): string {
  const scoreText = won ? `${attempts}/${puzzle.max_attempts}` : `X/${puzzle.max_attempts}`;
  const messages = getMessages(locale);
  const lines = [messages.nameGuessShareHeader(puzzle.reference_date, scoreText)];
  if (hintsUsed > 0) lines.push(messages.nameGuess.hintsUsed(hintsUsed));
  lines.push("");

  for (const fb of feedbacks) {
    const row = fb
      .map((s) => {
        if (s === "correct") return highContrast ? "🟦" : "🟩";
        if (s === "present") return highContrast ? "🟧" : "🟨";
        return "⬛";
      })
      .join("");
    lines.push(row);
  }
  const { shareUrl } = archiveEndActions("nameGuess", puzzle.reference_date, locale, archive);
  return withShareUrl(lines.join("\n"), shareUrl);
}

interface NameGuessResultsProps {
  archive?: boolean;
  puzzle: NameGuessPuzzle;
  guesses: string[];
  feedbacks: LetterStatus[][];
  status: GameStatus;
  locale: Locale;
  highContrast: boolean;
  hintsUsed?: number;
  t: NameGuessTranslations;
  onCopied?: () => void;
  onShareFailed?: () => void;
  titleRef?: RefObject<HTMLHeadingElement> | undefined;
  endedHere?: boolean;
}

/**
 * End of game, shown in the action bar in place of the keyboard. The bar
 * keeps the verdict, the answer and the buttons; the description, the stats
 * and the source open below them on request, so the final board stays in view.
 */
export function NameGuessResults({
  puzzle,
  guesses,
  feedbacks,
  status,
  locale,
  highContrast,
  hintsUsed = 0,
  t,
  onCopied,
  onShareFailed,
  titleRef,
  archive = false,
  endedHere = false,
}: NameGuessResultsProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const titleId = useId();
  const detailsId = useId();
  const details = useRef<HTMLDivElement>(null);
  const won = status === "won";
  const target = puzzle.target;
  const targetDisplayName = alignLoneLabel(
    target.labels[locale],
    target.canonical_name,
    target.id,
    locale,
  );
  const messages = getMessages(locale);

  useEffect(() => {
    if (detailsOpen) details.current?.scrollIntoView?.({ block: "nearest" });
  }, [detailsOpen]);

  const shareText = generateShareText({ puzzle, feedbacks, won, attempts: guesses.length, highContrast, hintsUsed, locale, archive });
  const end = archiveEndActions("nameGuess", puzzle.reference_date, locale, archive);

  const hasDetails = Boolean(target.clues || target.evidence[0]);

  return (
    <section aria-labelledby={titleId} class="name-guess-result" data-testid="game-result">
      <ResultCard
        game="nameGuess"
        locale={locale}
        messages={messages}
        referenceDate={puzzle.reference_date}
        score={won ? guesses.length : "X"}
        total={puzzle.max_attempts}
        title={messages.photocardVerdict.nameGuess[won ? "win" : guesses.length < puzzle.max_attempts ? "giveUp" : "loss"]}
        titleId={titleId}
        titleRef={titleRef}
        titleClass={`game-actions-title name-guess-result-title ${won ? "is-won" : "is-lost"}`}
        enter={endedHere}
      >
        <p class="name-guess-answer">
          {t.targetWas} <strong class="name-guess-target-name"><NoBreakHyphen text={targetDisplayName} /></strong>
        </p>
        {hintsUsed > 0 && <p class="name-guess-answer">{t.hintsUsed(hintsUsed)}</p>}
      </ResultCard>

      <EndActions
        locale={locale}
        messages={messages}
        shareText={shareText}
        analytics={{ game: "name-guess", locale, daily: end.analyticsDaily }}
        report={{
          game: "nameGuess",
          referenceDate: puzzle.reference_date,
          puzzleId: puzzle.puzzle_id,
          sources: puzzle.target.evidence.map((item) => item.source_url),
        }}
        daily={end.daily}
        secondary={end.secondary}
        links={
          <>
            {hasDetails ? (
              <button
                type="button"
                class={END_ACTION_LINK}
                aria-expanded={detailsOpen}
                aria-controls={detailsId}
                onClick={() => setDetailsOpen((open) => !open)}
              >
                <SourceToggleLabel open={detailsOpen} show={messages.viewSource} hide={messages.hideSource} />
              </button>
            ) : null}
            {end.archiveLink}
          </>
        }
        guard
        onCopied={onCopied}
        onShareFailed={onShareFailed}
      />

      {hasDetails && (
        <div ref={details} id={detailsId} class="callout name-guess-hints source-panel result-review" hidden={!detailsOpen}>
          <NameGuessDetails target={target} locale={locale} t={t} />
        </div>
      )}
    </section>
  );
}

function NameGuessDetails({ target, locale, t }: { target: NameGuessPuzzle["target"]; locale: Locale; t: NameGuessTranslations }) {
  const clues = target.clues;
  const agencyName = typeof clues?.agency === "object" ? clues.agency[locale] : clues?.agency;
  const formationYear = target.entity_type === "group" ? clues?.debut_year : undefined;
  const descriptionText = target.entity_type === "person" && clues?.debut_year
    ? t.artistDescription
    : clues?.description?.[locale];
  const primaryEvidence = target.evidence[0];
  const hasStats = Boolean(formationYear || agencyName || clues?.members_count);
  return (
    <>
      {descriptionText && (
        <p class="name-guess-hints-desc">
          {descriptionText}
        </p>
      )}
      {clues && hasStats && (
        <div class="result-stats">
          {formationYear && (
            <div class="result-stat">
              <span class="result-stat-label">{t.formationYear}</span> <strong class="result-stat-value">{formationYear}</strong>
            </div>
          )}
          {agencyName && (
            <div class="result-stat">
              <span class="result-stat-label">{t.recordLabel}</span> <strong class="result-stat-value name-guess-stat-text">{agencyName}</strong>
            </div>
          )}
          {clues.members_count && (
            <div class="result-stat">
              <span class="result-stat-label">{t.members}</span> <strong class="result-stat-value">{clues.members_count}</strong>
            </div>
          )}
        </div>
      )}
      {primaryEvidence && (
        <p class="name-guess-evidence">
          <SourceCitation
            url={primaryEvidence.source_url} entity={target.canonical_name}
            revision={primaryEvidence.revision_id}
            revisionTimestamp={primaryEvidence.revision_timestamp}
            locator={primaryEvidence.locator}
            fallbackSite={projectSite(primaryEvidence.source_url, getMessages(locale))}
            messages={getMessages(locale)}
            locale={locale}
          />
        </p>
      )}
    </>
  );
}
