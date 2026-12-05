import { SourceCitation } from "../Source/SourceCitation";
import { SourceToggleLabel } from "../Source/SourceToggleLabel";
import type { Ref } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import type { CodeGroupsPuzzle } from "../../data/code-groups";
import type {  Messages  } from "../../i18n/catalog-types";
import type { Locale } from "../../lib/quiz-types";
import { archiveEndActions } from "../Archive/archive-end-actions";
import { ResultCard } from "../Results/ResultCard";
import { END_ACTION_LINK, EndActions } from "../Results/EndActions";

export interface CodeGroupsResultProps {
  puzzle: CodeGroupsPuzzle;
  locale: Locale;
  messages: Messages;
  won: boolean;
  gaveUp?: boolean;
  attemptsUsed: number;
  nameByQid: ReadonlyMap<string, string>;
  titleRef: Ref<HTMLHeadingElement>;
  shareText: string;
  archive?: boolean;
  enter?: boolean;
}

/** The finished round: the result card with the revealed code, the end actions and the cited groups behind "View source". */
export function CodeGroupsResult({
  puzzle,
  locale,
  messages,
  won,
  gaveUp = false,
  attemptsUsed,
  nameByQid,
  titleRef,
  shareText,
  archive = false,
  enter = true,
}: CodeGroupsResultProps) {
  const [sourceOpen, setSourceOpen] = useState(false);
  const sourceId = useId();
  const source = useRef<HTMLDivElement>(null);
  const label = (id: string) => nameByQid.get(id) ?? id;
  const end = archiveEndActions("code", puzzle.reference_date, locale, archive);
  let verdict: "win" | "loss" | "giveUp" = "loss";
  if (won) verdict = "win";
  else if (gaveUp) verdict = "giveUp";

  useEffect(() => {
    if (sourceOpen) source.current?.scrollIntoView?.({ block: "nearest" });
  }, [sourceOpen]);

  return (
    <section class="game-result code-result" data-testid="game-result" aria-labelledby="code-result-title">
      <ResultCard
        game="code"
        locale={locale}
        messages={messages}
        referenceDate={puzzle.reference_date}
        score={won ? attemptsUsed : "X"}
        total={puzzle.max_attempts}
        title={messages.photocardVerdict.code[verdict]}
        titleId="code-result-title"
        titleRef={titleRef}
        titleClass={`game-actions-title result-title ${won ? "is-won" : "is-lost"}`}
        enter={enter}
      >
        <p>
          {messages.codeSecretLabel}: <strong>{puzzle.secret.map(label).join(" / ")}</strong>
        </p>
        <p>
          {messages.codeAttemptsUsed}: {attemptsUsed}/{puzzle.max_attempts}
        </p>
      </ResultCard>
      <EndActions
        locale={locale}
        messages={messages}
        shareText={shareText}
        analytics={{ game: "code", locale, daily: end.analyticsDaily }}
        report={{
          game: "code",
          referenceDate: puzzle.reference_date,
          puzzleId: puzzle.puzzle_id,
          sources: puzzle.symbols.map((symbol) => symbol.source.url),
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
        announce
      />
      <div ref={source} id={sourceId} class="code-source source-panel result-review" hidden={!sourceOpen}>
        <h3 class="code-source-title">{messages.codeAboutGroups}</h3>
        <ul>
          {puzzle.symbols.map((s) => {
            const entity = nameByQid.get(s.qid) ?? s.name;
            return (
              <li key={s.qid}>
                <strong>{entity}</strong>{" · "}
                <SourceCitation
                  url={s.source.url}
                  revision={s.source.revision_id}
                  revisionTimestamp={s.source.revision_timestamp}
                  locator={s.source.locator}
                  messages={messages}
                  locale={locale}
                  entity={entity}
                />
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
