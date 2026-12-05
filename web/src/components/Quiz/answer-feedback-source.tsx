import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";
import type {  Messages  } from "../../i18n/catalog-types";
import type { DisplayEvidence } from "./answer-evidence";
import { SourceCitation } from "../Source/SourceCitation";
import { SourceToggleLabel } from "../Source/SourceToggleLabel";

export function AnswerFeedbackSource({
  sourceOpen,
  sourceId,
  answers,
  explanation,
  evidence,
  clues = [],
  messages,
  locale = "pt-BR",
  onToggle,
}: {
  sourceOpen: boolean;
  sourceId: string;
  answers: ComponentChildren;
  explanation: string;
  evidence: DisplayEvidence[];
  clues?: { text: string; evidence: DisplayEvidence[] }[];
  messages: Messages;
  locale?: "pt-BR" | "en";
  onToggle: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sourceOpen) panel.current?.closest(".game-actions")?.scrollIntoView?.({ block: "nearest" });
  }, [sourceOpen]);

  return (
    <>
      <button
        class="btn btn-secondary"
        type="button"
        aria-expanded={sourceOpen}
        aria-controls={sourceId}
        onClick={onToggle}
      >
        <SourceToggleLabel open={sourceOpen} show={messages.showSource} hide={messages.hideSource} />
      </button>
      <div ref={panel} class="quiz-source source-panel" id={sourceId} hidden={!sourceOpen}>
        {answers && <p>{answers}</p>}
        <p>{explanation}</p>
        {evidence.map((item) => (
          <SourceItem key={`${item.source_url}-${item.revision_id}-${item.locator}`} item={item} messages={messages} locale={locale} />
        ))}
        {clues.map((clue) => (
          <div class="quiz-source-clue" data-testid="quiz-clue-source" key={clue.text}>
            <p><strong>{messages.clue}:</strong> {clue.text}</p>
            {clue.evidence.map((item) => (
              <SourceItem key={`${item.source_url}-${item.revision_id}-${item.locator}`} item={item} messages={messages} locale={locale} />
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

function SourceItem({ item, messages, locale }: { item: DisplayEvidence; messages: Messages; locale: "pt-BR" | "en" }) {
  return (
    <p class="quiz-source-item">
      <SourceCitation
        url={item.source_url}
        revision={item.revision_id}
        revisionTimestamp={item.revision_timestamp}
        locator={item.locator}
        fallbackSite={messages.source.project(item.project)}
        messages={messages}
        locale={locale}
      >
        {item.declaredReference && (
          <> {messages.declaredReference}: {item.declaredReference}.</>
        )}
      </SourceCitation>
    </p>
  );
}
