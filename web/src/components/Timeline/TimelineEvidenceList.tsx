import type { Locale, TimelineEvidence } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import { SourceCitation } from "../Source/SourceCitation";

/**
 * Each cited revision in words: the linked site and its language, the
 * revision and the place in the page, with the raw locator kept on the link.
 * A URL that cannot be linked falls back to the upstream source key.
 */
export function TimelineEvidenceList({ evidence, locale, entity }: {
  evidence: TimelineEvidence[];
  locale: Locale;
  entity?: string;
}) {
  const messages = getMessages(locale);
  return (
    <ul class="timeline-evidence-list">
      {evidence.map((ev) => (
        <li key={`${ev.source_key}-${ev.revision_id}-${ev.source_url}-${ev.locator}`} class="timeline-evidence-item">
          <SourceCitation
            url={ev.source_url} entity={entity}
            revision={ev.revision_id}
            revisionTimestamp={ev.revision_timestamp}
            locator={ev.locator}
            fallbackSite={ev.source_key}
            messages={messages}
            locale={locale}
          />
        </li>
      ))}
    </ul>
  );
}
