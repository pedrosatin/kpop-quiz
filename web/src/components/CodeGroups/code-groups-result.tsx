import type { Ref } from "preact";
import type { CodeGroupsPuzzle } from "../../data/code-groups";
import type {  Messages  } from "../../i18n/catalog-types";
import { formatRevisionTimestamp } from "../../lib/format-date";
import type { Locale } from "../../lib/quiz-types";
import { archiveEndActions } from "../Archive/archive-end-actions";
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
        const site = messages.source.citedWithVersion(
          "Wikidata",
          formatRevisionTimestamp(s.source.revision_timestamp, locale),
        );
        return (
          <li key={s.qid}>
            <a href={s.source.url} title={String(s.source.revision_id)}>
              {`${nameByQid.get(s.qid) ?? s.name} · ${site}`}
            </a>
          </li>
        );
      })}
    </ul>
  );
}

/** The finished round: verdict, revealed code, the end actions and the cited groups. */
export function CodeGroupsResult({ puzzle, locale, messages, won, attemptsUsed, nameByQid, resultRef, shareText, archive = false }: CodeGroupsResultProps) {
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
      <h2
        id="code-result-title"
        class={`result-title ${won ? "is-won" : "is-lost"}`}
        data-feedback="result"
      >
        {won ? messages.codeResultWon : messages.codeResultLost}
      </h2>
      <p>
        {messages.codeSecretLabel}: <strong>{puzzle.secret.map(label).join(" / ")}</strong>
      </p>
      <p>
        {messages.codeAttemptsUsed}: {attemptsUsed}/{puzzle.max_attempts}
      </p>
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
      <h3>{messages.codeAboutGroups}</h3>
      <GroupSources puzzle={puzzle} nameByQid={nameByQid} messages={messages} locale={locale} />
      <p>Wikidata · CC0</p>
    </section>
  );
}
