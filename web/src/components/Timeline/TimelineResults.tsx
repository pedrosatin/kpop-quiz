import { ResultMarkIcon } from "../Results/ResultMarkIcon";
import { SourceDisclosureLabel } from "../Source/SourceDisclosureLabel";
import { photocardOutcome } from "../Results/photocard-outcome";
import { useId, useMemo } from "preact/hooks";
import type { Locale, TimelineEvent } from "../../lib/quiz-types";
import type { TimelineResultsProps } from "./types";
import { DEFAULT_TIMELINE_MESSAGES } from "./types";
import { getCanonicalChronologicalOrder } from "./timeline-utils";
import { TimelineEvidenceList } from "./TimelineEvidenceList";
import { getMessages } from "../../i18n/registry";
import { archiveEndActions } from "../Archive/archive-end-actions";
import { EndActions } from "../Results/EndActions";
import { ResultCard } from "../Results/ResultCard";

export function TimelineResults({
  score,
  gaveUp = false,
  totalEvents,
  results,
  canonicalEvents,
  events,
  referenceDate,
  puzzleId,
  shareText,
  locale = "pt-BR",
  onCopied,
  onShareFailed,
  messages,
  titleRef,
  archive = false,
  enter = true,
}: TimelineResultsProps) {
  const titleId = useId();
  const msgs = withDefaults(DEFAULT_TIMELINE_MESSAGES[locale] || DEFAULT_TIMELINE_MESSAGES["pt-BR"], messages);
  const end = archiveEndActions("timeline", referenceDate ?? "", locale, archive);

  const chronologicalEvents = useMemo(() => {
    const list = canonicalEvents ?? events ?? [];
    return getCanonicalChronologicalOrder(list);
  }, [canonicalEvents, events]);

  const playerPositions = useMemo(
    () => new Map((events ?? []).map((event, index) => [event.id, index + 1])),
    [events]
  );

  const total = totalEvents ?? chronologicalEvents.length;
  const positionLabels = { player: msgs.playerPosition, right: msgs.rightPosition };

  return (
    <section class="timeline-results result-review" data-testid="game-result" aria-labelledby={titleId}>
      <ResultCard
        game="timeline"
        locale={locale}
        messages={getMessages(locale)}
        referenceDate={referenceDate}
        score={score}
        total={total}
        title={getMessages(locale).photocardVerdict.timeline[photocardOutcome(score, total, gaveUp)]}
        titleId={titleId}
        titleRef={titleRef}
        titleClass="timeline-results-score"
        enter={enter}
        marks={results}
      />

      <EndActions
        locale={locale}
        messages={getMessages(locale)}
        shareText={shareText}
        analytics={{ game: "timeline", locale, daily: end.analyticsDaily }}
        report={{
          game: "timeline",
          referenceDate,
          puzzleId,
          sources: chronologicalEvents.flatMap((event) => event.evidence.map((item) => item.source_url)),
        }}
        daily={end.daily}
        secondary={end.secondary}
        links={end.archiveLink}
        guard
        announce
        onCopied={onCopied}
        onShareFailed={onShareFailed}
      />

      <div class="timeline-results-summary">
        <h3 class="timeline-results-summary-heading">{msgs.summaryHeading}</h3>
        <ol class="timeline-results-list" role="list">
          {chronologicalEvents.map((event, index) => (
            <TimelineResultItem key={event.id} event={event} index={index} locale={locale}
              isCorrect={results[index] ?? false} correctLabel={msgs.correctPosition} incorrectLabel={msgs.incorrectPosition}
              playerPosition={playerPositions.get(event.id)} positionLabels={positionLabels} />
          ))}
        </ol>
      </div>

      <details class="timeline-evidence-details">
        <summary class="timeline-evidence-summary"><SourceDisclosureLabel messages={getMessages(locale)} /></summary>
        <div class="timeline-evidence-panel">
          {chronologicalEvents.map((event) => {
            const eventTitle =
              event.title[locale] || event.title["pt-BR"] || event.entity_name;
            return (
              <div key={event.id} class="timeline-evidence-event">
                <h4 class="timeline-evidence-event-title">{eventTitle}</h4>
                <TimelineEvidenceList evidence={event.evidence} locale={locale} entity={eventTitle} />
              </div>
            );
          })}
        </div>
      </details>

    </section>
  );
}

function withDefaults<T extends object>(defaults: T, overrides: Partial<T> | undefined): T {
  const merged: T = { ...defaults };
  for (const [key, value] of Object.entries(overrides ?? {})) {
    if (value !== undefined) (merged as Record<string, unknown>)[key] = value;
  }
  return merged;
}

function TimelineResultItem({ event, index, locale, isCorrect, correctLabel, incorrectLabel, playerPosition, positionLabels }: {
  event: TimelineEvent;
  index: number;
  locale: Locale;
  isCorrect: boolean;
  correctLabel: string;
  incorrectLabel: string;
  playerPosition: number | undefined;
  positionLabels: { player: (position: number) => string; right: (position: number) => string };
}) {
  const accuracyClass = isCorrect ? "is-correct" : "is-incorrect";
  const indicatorLabel = isCorrect ? correctLabel : incorrectLabel;
  const displayDate = event.display_date[locale] ?? event.display_date["pt-BR"];
  const title = event.title[locale] || event.title["pt-BR"] || event.entity_name;
  return (
    <li class={`timeline-results-item ${accuracyClass}`}>
      <div class="timeline-results-item-header">
        <span role="img" class={`timeline-accuracy-badge ${accuracyClass}`} aria-label={indicatorLabel}>
          <ResultMarkIcon className="timeline-accuracy-symbol" correct={isCorrect} />
        </span>
        <span class="timeline-revealed-date">{displayDate}</span>
      </div>
      <div class="timeline-results-item-body">
        <span class="timeline-results-item-title">{title}</span>
        <p class="timeline-results-positions" data-testid="timeline-result-positions">
          {playerPosition !== undefined && (
            <>
              <span>{positionLabels.player(playerPosition)}</span>
              <span aria-hidden="true"> · </span>
            </>
          )}
          <span>{positionLabels.right(index + 1)}</span>
        </p>
      </div>
    </li>
  );
}
