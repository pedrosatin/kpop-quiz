import { sourcePlace } from "../../lib/source-label";
import { photocardOutcome } from "../Results/photocard-outcome";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import type { ConnectionsPuzzle, Locale } from "../../lib/quiz-types";
import type { ConnectionsResultsProps } from "./types";
import { DIFFICULTY_COLORS } from "./types";
import { getMessages } from "../../i18n/registry";
import type { Messages } from "../../i18n/catalog-types";
import { buildLocalizedDisplayNames } from "../../lib/display-name";
import { withShareUrl } from "../Results/share-text";
import { archiveEndActions } from "../Archive/archive-end-actions";
import { EndActions, END_ACTION_LINK } from "../Results/EndActions";
import { ResultCard } from "../Results/ResultCard";
import { citedRevisionLabel, citedSite, SourceLink } from "../Source/SourceCitation";
import { SourceToggleLabel } from "../Source/SourceToggleLabel";
export { RESULT_GUARD_MS } from "../Results/use-result-action-guard";

export function generateShareText({
  puzzle,
  guessHistory,
  mistakesRemaining,
  locale,
  monochrome,
  archive = false,
}: {
  puzzle: ConnectionsResultsProps["puzzle"];
  guessHistory: string[][];
  mistakesRemaining: number;
  locale: ConnectionsResultsProps["locale"];
  monochrome: boolean;
  archive?: boolean;
}): string {
  const attempts = guessHistory.length;
  const mistakesUsed = 4 - mistakesRemaining;
  const solvedCount = puzzle.categories.filter((c) =>
    guessHistory.some((g) => c.item_ids.every((id) => g.includes(id)))
  ).length;

  const messages = getMessages(locale);
  const header = messages.connectionsShareHeader(puzzle.reference_date);
  const resultLine = messages.connectionsShareResultLine(solvedCount);
  const attemptsLine = messages.connectionsShareGuessesLine(attempts, mistakesUsed);

  const rows = guessHistory.map((guess) => {
    return guess
      .map((itemId) => {
        const cat = puzzle.categories.find((c) => c.item_ids.includes(itemId));
        if (!cat) return "⬜";
        const diff = cat.difficulty_level;
        return monochrome ? DIFFICULTY_COLORS[diff].mono : DIFFICULTY_COLORS[diff].emoji;
      })
      .join("");
  });

  const { shareUrl } = archiveEndActions("connections", puzzle.reference_date, locale, archive);
  return withShareUrl(
    `${header}\n${resultLine}\n${attemptsLine}\n\n${rows.join("\n")}`,
    shareUrl,
  );
}

interface SourceLine {
  key: string;
  itemName: string | null;
  project: "Wikidata" | "Wikipedia";
  revision: number;
  revisionTimestamp?: string | undefined;
  url: string;
  locator: string;
}

function categorySources(
  puzzle: ConnectionsPuzzle,
  categoryId: string,
  locale: Locale,
): SourceLine[] {
  const category = puzzle.categories.find((c) => c.id === categoryId);
  if (!category) return [];
  const displayNames = buildLocalizedDisplayNames(puzzle.items, locale);
  const lines = new Map<string, SourceLine>();
  for (const evidence of category.evidence) {
    const key = `${evidence.source_url}\u0000${evidence.revision_id}`;
    if (lines.has(key)) continue;
    const qid = evidence.fact_base_id.split("$")[0];
    const item = puzzle.items.find((i) => i.id === qid);
    let project: SourceLine["project"] = "Wikipedia";
    try {
      if (new URL(evidence.source_url).hostname === "www.wikidata.org") project = "Wikidata";
    } catch {}
    lines.set(key, {
      key,
      itemName: item ? displayNames.get(item.id) || item.canonical_name : null,
      project,
      revision: evidence.revision_id,
      revisionTimestamp: evidence.revision_timestamp,
      url: evidence.source_url,
      locator: evidence.locator,
    });
  }
  return [...lines.values()];
}

function lineSite(line: SourceLine, messages: Messages, locale: Locale): string {
  const site = citedSite(line.url, messages.source.project(line.project), messages);
  return citedRevisionLabel(site ?? messages.source.project(line.project), line.revisionTimestamp, messages, locale);
}

/**
 * End of game, shown in the action bar in place of the controls. The bar
 * keeps the verdict and the buttons; the explanation and sources of every
 * category open below them on request, so the solved board stays in view.
 */
export function ConnectionsResults({
  puzzle,
  gameStatus,
  guessHistory,
  mistakesRemaining,
  onCopied,
  onShareFailed,
  titleRef,
  locale,
  messages,
  archive = false,
  enter = true,
}: ConnectionsResultsProps) {
  const [monochrome, setMonochrome] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const titleId = useId();
  const sourceId = useId();
  const source = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (sourceOpen) source.current?.scrollIntoView?.({ block: "nearest" });
  }, [sourceOpen]);

  const isWon = gameStatus === "won";
  const gaveUp = gameStatus === "lost" && mistakesRemaining > 0;
  const mistakesUsed = 4 - mistakesRemaining;
  const summary = isWon
    ? messages.connectionsResultSummaryWon(mistakesUsed)
    : gaveUp ? null : messages.connectionsResultSummaryLost;

  const shareText = generateShareText({ puzzle, guessHistory, mistakesRemaining, locale, monochrome, archive });
  const end = archiveEndActions("connections", puzzle.reference_date, locale, archive);

  const categories = [...puzzle.categories].toSorted((a, b) => a.difficulty_level - b.difficulty_level);
  const guessMarks = guessHistory.map((guess) =>
    puzzle.categories.some((category) => category.item_ids.every((id) => guess.includes(id))),
  );
  const solvedCount = guessMarks.filter(Boolean).length;
  const title = messages.photocardVerdict.connections[photocardOutcome(solvedCount, categories.length, gaveUp)];
  const summaryId = useId();

  return (
    <section class="connections-result" data-testid="game-result" aria-labelledby={titleId}>
      <ResultCard
        game="connections"
        locale={locale}
        messages={messages}
        referenceDate={puzzle.reference_date}
        score={solvedCount}
        total={puzzle.categories.length}
        title={title}
        titleId={titleId}
        titleRef={titleRef}
        titleClass={`game-actions-title connections-result-title ${isWon ? "is-won" : "is-lost"}`}
        enter={enter}
        describedBy={summary ? summaryId : undefined}
        describeScore
        marks={guessMarks}
      >
        {summary && <p id={summaryId} class="connections-result-summary">{summary}</p>}
      </ResultCard>

      <EndActions
        locale={locale}
        messages={messages}
        shareText={shareText}
        analytics={{ game: "connections", locale, daily: end.analyticsDaily }}
        report={{
          game: "connections",
          referenceDate: puzzle.reference_date,
          puzzleId: puzzle.puzzle_id,
          sources: puzzle.categories.flatMap((category) => category.evidence.map((item) => item.source_url)),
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
        onCopied={onCopied}
        onShareFailed={onShareFailed}
      />

      <label class="share-toggle connections-share-toggle">
        <input
          type="checkbox"
          checked={monochrome}
          onChange={(e) => setMonochrome((e.target as HTMLInputElement).checked)}
        />
        <span>{messages.connectionsHighContrastShare}</span>
      </label>

      <div ref={source} id={sourceId} class="connections-source source-panel result-review" hidden={!sourceOpen}>
        {categories.map((category) => (
          <div key={category.id} class="connections-source-category">
            <h3 class="connections-source-title">{category.label[locale] || category.label["pt-BR"]}</h3>
            <p>{category.explanation[locale] || category.explanation["pt-BR"]}</p>
            <ul>
              {categorySources(puzzle, category.id, locale).map((line) => (
                <li key={line.key}>
                  {line.itemName
                    ? messages.connectionsSourceItem(line.itemName, lineSite(line, messages, locale))
                    : `${lineSite(line, messages, locale)}.`}{" "}
                  <span class="source-citation-text">{messages.source.place(sourcePlace(line.locator))} </span>
                  <SourceLink url={line.url} locator={line.locator} entity={line.itemName ?? category.label[locale]} revision={line.revision} messages={messages} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}
