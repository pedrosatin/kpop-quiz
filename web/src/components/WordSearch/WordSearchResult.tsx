import type { Ref } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import type { WordSearchPuzzle } from "../../lib/word-search-types";
import type { Locale } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import { buildLocalizedDisplayNames } from "../../lib/display-name";
import { formatTime, generateWordSearchShareSummary } from "./utils";
import { archiveEndActions } from "../Archive/archive-end-actions";
import { EndActions, END_ACTION_LINK } from "../Results/EndActions";
import { ResultCard } from "../Results/ResultCard";
import { SourceCitation } from "../Source/SourceCitation";
import { SourceToggleLabel } from "../Source/SourceToggleLabel";

interface SourceLine {
  key: string;
  project: "Wikidata" | "Wikipedia";
  revision: number;
  revisionTimestamp?: string | undefined;
  url: string;
  locator: string;
}

/**
 * One line per cited place: the same revision at two locators gives two
 * lines, so no location is dropped. Mirrors groupEvidence in the quiz.
 */
export function wordSources(puzzle: WordSearchPuzzle, wordId: string): SourceLine[] {
  const word = puzzle.words.find((w) => w.id === wordId);
  if (!word) return [];
  const lines = new Map<string, SourceLine>();
  for (const evidence of word.evidence) {
    const key = `${evidence.source_url}\u0000${evidence.revision_id}\u0000${evidence.locator}`;
    if (lines.has(key)) continue;
    let project: SourceLine["project"] = "Wikipedia";
    try {
      if (new URL(evidence.source_url).hostname === "www.wikidata.org") project = "Wikidata";
    } catch {}
    lines.set(key, {
      key,
      project,
      revision: evidence.revision_id,
      revisionTimestamp: evidence.revision_timestamp,
      url: evidence.source_url,
      locator: evidence.locator,
    });
  }
  return [...lines.values()];
}

interface WordSearchResultProps {
  puzzle: WordSearchPuzzle;
  locale: Locale;
  elapsedSeconds: number;
  foundCount?: number;
  gaveUp?: boolean;
  titleRef?: Ref<HTMLHeadingElement>;
  onCopied?: () => void;
  onShareFailed?: () => void;
  daily?: boolean;
  archive?: boolean;
  shareUrl?: string;
  enter?: boolean;
}

/**
 * End of the puzzle, shown in the action bar in place of the progress. The
 * bar keeps the verdict and the buttons; the sources of every word open
 * below them on request, so the solved grid stays in view.
 */
export function WordSearchResult({
  puzzle,
  locale,
  elapsedSeconds,
  foundCount,
  gaveUp = false,
  titleRef,
  onCopied,
  onShareFailed,
  daily = true,
  archive = false,
  enter = true,
  shareUrl,
}: WordSearchResultProps) {
  const messages = getMessages(locale);
  const t = messages.wordSearch;
  const displayNames = buildLocalizedDisplayNames(puzzle.words, locale);
  const [sourceOpen, setSourceOpen] = useState(false);
  const titleId = useId();
  const summaryId = useId();
  const sourceId = useId();
  const source = useRef<HTMLDivElement>(null);
  const end = archiveEndActions("wordSearch", puzzle.reference_date, locale, archive);

  const total = puzzle.words.length;
  const found = foundCount ?? total;
  const shareText = generateWordSearchShareSummary(puzzle, found, total, elapsedSeconds, locale, {
    daily: daily || archive,
    shareUrl: shareUrl ?? end.shareUrl,
  });

  useEffect(() => {
    if (sourceOpen) source.current?.scrollIntoView?.({ block: "nearest" });
  }, [sourceOpen]);

  return (
    <section class="word-search-result" data-testid="game-result" aria-labelledby={titleId}>
      <ResultCard
        game="wordSearch"
        locale={locale}
        messages={messages}
        referenceDate={daily || archive ? puzzle.reference_date : undefined}
        score={found}
        total={total}
        title={messages.photocardVerdict.wordSearch[gaveUp ? "giveUp" : "win"]}
        titleId={titleId}
        titleRef={titleRef}
        titleClass="game-actions-title word-search-result-title"
        enter={enter}
        describedBy={summaryId}
      >
        <p id={summaryId} class="word-search-result-summary">{t.resultSummary(found, formatTime(elapsedSeconds))}</p>
      </ResultCard>

      <EndActions
        locale={locale}
        messages={messages}
        shareText={shareText}
        analytics={{ game: "word-search", locale, daily: archive ? "no" : daily ? "yes" : "no" }}
        report={{
          game: "wordSearch",
          referenceDate: puzzle.reference_date,
          puzzleId: puzzle.puzzle_id,
          sources: puzzle.words.flatMap((word) => word.evidence.map((item) => item.source_url)),
        }}
        daily={archive || !daily ? undefined : { game: "wordSearch", referenceDate: puzzle.reference_date }}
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
            {daily || archive ? end.archiveLink : null}
          </>
        }
        fallbackRows={2}
        onCopied={onCopied}
        onShareFailed={onShareFailed}
      />

      <div ref={source} id={sourceId} class="word-search-source source-panel result-review" hidden={!sourceOpen}>
        {puzzle.words.map((word) => {
          const clue = word.clue?.[locale] || word.clue?.en;
          return (
            <div key={word.id} class="word-search-source-word">
              <h3 class="word-search-source-title">{displayNames.get(word.id) ?? word.canonical_name}</h3>
              {clue && (
                <p class="word-search-source-clue">
                  <strong>{t.evidenceClue}</strong> {clue}
                </p>
              )}
              <ul>
                <li>
                  <a
                    href={`https://www.wikidata.org/wiki/${word.id}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={messages.openWikidataNamed(displayNames.get(word.id) ?? word.canonical_name)}
                  >
                    {t.evidenceWikidataId}
                  </a>
                </li>
                {wordSources(puzzle, word.id).map((line) => (
                  <li key={line.key}>
                    <SourceCitation
                      url={line.url} entity={displayNames.get(word.id) ?? word.canonical_name}
                      revision={line.revision}
                      revisionTimestamp={line.revisionTimestamp}
                      locator={line.locator}
                      fallbackSite={messages.source.project(line.project)}
                      messages={messages}
                      locale={locale}
                    />
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>
    </section>
  );
}
