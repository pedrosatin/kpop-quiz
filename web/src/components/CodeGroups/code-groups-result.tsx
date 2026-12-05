import { SourceCitation } from "../Source/SourceCitation";
import type { Ref } from "preact";
import type { CodeGroupsPuzzle } from "../../data/code-groups";
import type {  Messages  } from "../../i18n/catalog-types";
import type { Locale } from "../../lib/quiz-types";
import { archiveEndActions } from "../Archive/archive-end-actions";
import { ResultCard } from "../Results/ResultCard";
import { EndActions } from "../Results/EndActions";

export interface CodeGroupsResultProps {
  puzzle: CodeGroupsPuzzle;
  locale: Locale;
  messages: Messages;
  won: boolean;
  attemptsUsed: number;
  nameByQid: ReadonlyMap<string, string>;
  resultRef: Ref<HTMLElement>;
  shareText: string;
  archive?: boolean;
  enter?: boolean;
}

function GroupSources({
  puzzle,
  nameByQid,
  messages,
  locale,
}: Pick<CodeGroupsResultProps, "puzzle" | "nameByQid" | "messages" | "locale">) {
  return (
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
  );
}

/** The finished round: verdict, revealed code, the end actions and the cited groups. */
export function CodeGroupsResult({ puzzle, locale, messages, won, attemptsUsed, nameByQid, resultRef, shareText, archive = false, enter = true }: CodeGroupsResultProps) {
  const label = (id: string) => nameByQid.get(id) ?? id;
  const end = archiveEndActions("code", puzzle.reference_date, locale, archive);
  return (
    <section
      class="game-result code-result"
      data-testid="game-result"
      aria-labelledby="code-result-title"
      tabIndex={-1}
      ref={resultRef}
    >
      <ResultCard
        game="code"
        locale={locale}
        messages={messages}
        referenceDate={puzzle.reference_date}
        score={won ? attemptsUsed : "X"}
        total={puzzle.max_attempts}
        title={messages.photocardVerdict.code[won ? "win" : "loss"]}
        titleId="code-result-title"
        titleClass={`result-title ${won ? "is-won" : "is-lost"}`}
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
        links={end.archiveLink}
        guard
        announce
      />
      <div class="result-review">
        <h3>{messages.codeAboutGroups}</h3>
        <GroupSources puzzle={puzzle} nameByQid={nameByQid} messages={messages} locale={locale} />
      </div>
    </section>
  );
}
