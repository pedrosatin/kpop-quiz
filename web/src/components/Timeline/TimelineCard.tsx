import type { TimelineCardProps } from "./types";
import { TimelineMoveButton } from "./timeline-move-button";
import {
  cardMoveLimits,
  timelineCardClass,
  timelineCardMoveLabels,
  timelineEventDescription,
  timelineEventTitle,
} from "./timeline-board-state";

export function TimelineCard({
  event,
  index,
  totalEvents,
  locale = "pt-BR",
  gameStatus = "in_progress",
  canMoveUp,
  canMoveDown,
  onMoveUp,
  onMoveDown,
  onPointerDown,
  isDragging = false,
  messages,
}: TimelineCardProps) {
  const isSubmitted = gameStatus === "submitted";
  const { upDisabled, downDisabled } = cardMoveLimits({ index, totalEvents, isSubmitted, canMoveUp, canMoveDown });
  const labels = timelineCardMoveLabels(locale, messages);
  const title = timelineEventTitle(event, locale);
  const description = timelineEventDescription(event, locale);

  return (
    <li
      class={timelineCardClass(isDragging, false, isSubmitted)}
      role="listitem"
      onPointerDown={(e: PointerEvent) => {
        if (!isSubmitted) onPointerDown?.(index, e);
      }}
      data-testid={`timeline-card-${event.id}`}
      data-index={index}
    >
      <div class="timeline-card-header">
        <div class="timeline-card-badge-wrap">
          <span class="timeline-card-badge">#{index + 1}</span>
          <span
            class={`timeline-drag-handle${isSubmitted ? " is-disabled" : ""}`}
            aria-hidden="true"
          >
            ⋮⋮
          </span>
        </div>
        <div class="timeline-card-actions">
          <TimelineMoveButton
            eventId={event.id}
            direction="up"
            label={labels.moveUp(title)}
            disabled={upDisabled}
            onMove={(byPointer) => onMoveUp?.(index, byPointer)}
          />
          <TimelineMoveButton
            eventId={event.id}
            direction="down"
            label={labels.moveDown(title)}
            disabled={downDisabled}
            onMove={(byPointer) => onMoveDown?.(index, byPointer)}
          />
        </div>
      </div>
      <div class="timeline-card-body">
        <h3 class="timeline-card-title">{title}</h3>
        {description && <p class="timeline-card-description">{description}</p>}
      </div>
    </li>
  );
}
