import type { RefObject } from "preact";
import { getMessages } from "../../i18n/registry";
import type { Locale, NameGuessHint } from "../../lib/quiz-types";
import { projectSite, SourceCitation } from "../Source/SourceCitation";

interface NameGuessHintsProps {
  hints: NameGuessHint[];
  locale: Locale;
  lastHintRef: RefObject<HTMLLIElement>;
}

export function NameGuessHints({ hints, locale, lastHintRef }: NameGuessHintsProps) {
  const messages = getMessages(locale);
  return (
    <ol class="callout name-guess-hint-list">
      {hints.map((hint, index) => (
        <li key={hint.text[locale]} tabIndex={-1} ref={index === hints.length - 1 ? lastHintRef : null}>
          <p>{hint.text[locale]}</p>
          {hint.evidence.map((source) => (
            <p key={`${source.source_url}:${source.locator}`} class="name-guess-evidence">
              <SourceCitation
                url={source.source_url}
                revision={source.revision_id}
                revisionTimestamp={source.revision_timestamp}
                locator={source.locator}
                fallbackSite={projectSite(source.source_url, messages)}
                messages={messages}
                locale={locale}
              />
            </p>
          ))}
        </li>
      ))}
    </ol>
  );
}
