import type { Ref } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import type { StrandsPuzzle } from "../../lib/strands-types";
import type { Locale } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import { archiveEndActions } from "../Archive/archive-end-actions";
import { EndActions, END_ACTION_LINK } from "../Results/EndActions";
import { ResultCard } from "../Results/ResultCard";
import { SourceCitation } from "../Source/SourceCitation";
import { formatStrandsTime, generateStrandsShareSummary } from "./strands-share";
import { strandsWordKey } from "../../lib/strands-types";
import { SourceToggleLabel } from "../Source/SourceToggleLabel";

interface SourceLine {
  key: string;
  project: "Wikidata" | "Wikipedia";
  revision: number;
  revisionTimestamp?: string | undefined;
  url: string;
  locator: string;
}

function wordSources(puzzle: StrandsPuzzle, wordKey: string): SourceLine[] {
  const word = puzzle.words.find((entry) => strandsWordKey(entry) === wordKey);
  if (!word?.evidence) return [];
  const lines = new Map<string, SourceLine>();
  for (const evidence of word.evidence) {
    const key = `${evidence.source_url}\u0000${evidence.revision_id}\u0000${evidence.locator}`;
    if (lines.has(key)) continue;
    let project: SourceLine["project"] = "Wikipedia";
    try {
      if (new URL(evidence.source_url).hostname === "www.wikidata.org") project = "Wikidata";
    } catch {
    }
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

interface StrandsResultProps {
  puzzle: StrandsPuzzle;
  locale: Locale;
  elapsedSeconds: number;
  foundCount: number;
  gaveUp?: boolean;
  spangramFound: boolean;
  titleRef?: Ref<HTMLHeadingElement>;
  onCopied?: () => void;
  onShareFailed?: () => void;
  daily?: boolean;
  archive?: boolean;
  enter?: boolean;
}

export function StrandsResult({
  puzzle,
  locale,
  elapsedSeconds,
  foundCount,
  gaveUp = false,
  spangramFound,
  titleRef,
  onCopied,
  onShareFailed,
  daily = true,
  archive = false,
  enter = true,
}: StrandsResultProps) {
  const messages = getMessages(locale);
  const t = messages.strands;
  const [sourceOpen, setSourceOpen] = useState(false);
  const titleId = useId();
  const summaryId = useId();
  const sourceId = useId();
  const source = useRef<HTMLDivElement>(null);
  const end = archiveEndActions("strands", puzzle.reference_date, locale, archive);

  const total = puzzle.words.length;
  const shareText = generateStrandsShareSummary(puzzle, foundCount, total, elapsedSeconds, locale, {
    daily: daily || archive,
    shareUrl: end.shareUrl,
  });

  useEffect(() => {
    if (sourceOpen) source.current?.scrollIntoView?.({ block: "nearest" });
  }, [sourceOpen]);

  return (
    <section class="strands-result word-search-result" data-testid="game-result" aria-labelledby={titleId}>
      <ResultCard
        game="strands"
        locale={locale}
        messages={messages}
        referenceDate={daily || archive ? puzzle.reference_date : undefined}
        score={foundCount}
        total={total}
        title={messages.photocardVerdict.strands[gaveUp ? "giveUp" : "win"]}
        titleId={titleId}
        titleRef={titleRef}
        titleClass="game-actions-title strands-result-title word-search-result-title"
        enter={enter}
        describedBy={summaryId}
      >
        <p id={summaryId} class="word-search-result-summary">
          {t.resultSummary(foundCount, formatStrandsTime(elapsedSeconds))}
        </p>
        <p data-testid="spangram-result">{spangramFound ? t.spangramFound : t.spangramPending}</p>
      </ResultCard>

      <EndActions
        locale={locale}
        messages={messages}
        shareText={shareText}
        analytics={{ game: "strands", locale, daily: archive ? "no" : daily ? "yes" : "no" }}
        report={{
          game: "strands",
          referenceDate: puzzle.reference_date,
          puzzleId: puzzle.puzzle_id,
          sources: puzzle.words.flatMap((word) => (word.evidence ?? []).map((item) => item.source_url)),
        }}
        daily={archive || !daily ? undefined : { game: "strands", referenceDate: puzzle.reference_date }}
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
          const key = strandsWordKey(word);
          const name = word.labels[locale] || word.labels.en;
          return (
            <div key={key} class="word-search-source-word">
              <h3 class="word-search-source-title">
                {name}
                {word.is_spangram ? ` (${t.spangramLabel})` : ""}
              </h3>
              <ul>
                {word.id && (
                  <li>
                    <a
                      href={`https://www.wikidata.org/wiki/${word.id}`}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={messages.openWikidataNamed(name)}
                    >
                      {messages.wordSearch.evidenceWikidataId}
                    </a>
                  </li>
                )}
                {wordSources(puzzle, key).map((line) => (
                  <li key={line.key}>
                    <SourceCitation
                      url={line.url} entity={name}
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
