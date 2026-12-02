import { useRef } from "preact/hooks";
import { TimelineCardList } from "./timeline-card-list";
import { TimelineControls } from "./TimelineControls";
import { timelineBoardMessages } from "./timeline-board-state";
import { useTimelineBoardDrag } from "./useTimelineBoardDrag";
import { useTimelineBoardItems } from "./useTimelineBoardItems";
import type { TimelineBoardProps } from "./types";

export function TimelineBoard({
  events,
  locale = "pt-BR",
  gameStatus = "in_progress",
  onMoveUp,
  onMoveDown,
  onReorder,
  onSubmit,
  onGiveUp,
  messages: customMessages,
}: TimelineBoardProps) {
  const messages = timelineBoardMessages(locale, customMessages);
  const isSubmitted = gameStatus === "submitted";
  const wrapperRef = useRef<HTMLDivElement>(null);

  const { items, announcement, listRef, moveByButton, moveByDrag } = useTimelineBoardItems({
    events,
    locale,
    isSubmitted,
    messages,
    onMoveUp,
    onMoveDown,
    onReorder,
  });

  const drag = useTimelineBoardDrag({
    itemCount: items.length,
    isSubmitted,
    wrapperRef,
    listRef,
    onReorder,
    onMoved: moveByDrag,
  });

  return (
    <div ref={wrapperRef} class="timeline-board-wrapper">
      <div class="timeline-live-region visually-hidden" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </div>

      <h2 id="timeline-board-heading" class="visually-hidden">
        {messages.boardAria}
      </h2>
      <TimelineCardList
        items={items}
        locale={locale}
        gameStatus={gameStatus}
        messages={messages}
        drag={drag}
        onMove={moveByButton}
        listRef={listRef}
      />

      {onSubmit && (
        <TimelineControls
          gameStatus={gameStatus}
          onSubmit={onSubmit}
          onGiveUp={onGiveUp}
          locale={locale}
          messages={messages}
        />
      )}
    </div>
  );
}
