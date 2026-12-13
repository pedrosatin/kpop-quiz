import { requireDefined } from "../../lib/guards";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { prefersReducedMotion } from "../../lib/motion";
import type { Locale, TimelineEvent } from "../../lib/quiz-types";
import type { TimelineBoardMessages } from "./types";
import {
  buttonMoveTarget,
  focusAfterMoveId,
  isBoardIndex,
  moveItem,
  swapItems,
  timelineEventTitle,
  type MoveDirection,
} from "./timeline-board-state";
import { cardOffsets, settleCard, slideCards, stopSlides, type CardOffsets } from "./timeline-slide";

export interface DragReleaseMotion {
  dragCard: HTMLElement;
  dragTopBefore: number;
  neighborBefore: CardOffsets;
}

interface UseTimelineBoardItemsProps {
  events: TimelineEvent[];
  locale: Locale;
  isSubmitted: boolean;
  messages: TimelineBoardMessages;
  onMoveUp?: ((index: number) => void) | undefined;
  onMoveDown?: ((index: number) => void) | undefined;
  onReorder?: ((fromIndex: number, toIndex: number) => void) | undefined;
}

/**
 * The order on screen, which follows `events` and changes at once on a move,
 * the live announcement of the last move, the focus kept on the card moved by
 * a button, and the moved card kept in view above the action bar.
 */
export function useTimelineBoardItems({
  events,
  locale,
  isSubmitted,
  messages,
  onMoveUp,
  onMoveDown,
  onReorder,
}: UseTimelineBoardItemsProps) {
  const [items, setItems] = useState<TimelineEvent[]>(events);
  const [announcement, setAnnouncement] = useState<string>("");
  const [lastMoved, setLastMoved] = useState<{ id: string; direction: MoveDirection } | null>(null);
  const lastRevealed = useRef<string | null>(null);
  const listRef = useRef<HTMLOListElement>(null);
  const slideFrom = useRef<CardOffsets | null>(null);
  const pendingSettle = useRef<{ card: HTMLElement; topBefore: number } | null>(null);

  const prepareSlide = useCallback((animate: boolean, dragged?: Element) => {
    slideFrom.current = animate && !prefersReducedMotion() ? cardOffsets(listRef.current, dragged) : null;
    pendingSettle.current = null;
    stopSlides(listRef.current);
  }, []);

  useEffect(() => {
    setItems(events);
  }, [events]);

  const moveByButton = useCallback(
    (index: number, direction: MoveDirection, byPointer = false) => {
      if (isSubmitted) return;
      const targetIndex = buttonMoveTarget(index, direction, items.length);
      if (targetIndex === null) return;
      prepareSlide(byPointer);
      const currentItem = requireDefined(items[index], "Missing timeline item at source index");
      const nextItems = swapItems(items, index, targetIndex);
      setItems(nextItems);

      const title = timelineEventTitle(currentItem, locale);
      setAnnouncement(messages.itemMoved(title, targetIndex + 1, nextItems.length));
      setLastMoved({ id: currentItem.id, direction });
      lastRevealed.current = currentItem.id;

      const onMove = direction === "up" ? onMoveUp : onMoveDown;
      onMove?.(index);
      onReorder?.(index, targetIndex);
    },
    [isSubmitted, items, locale, messages, onMoveUp, onMoveDown, onReorder, prepareSlide]
  );

  const moveByDrag = useCallback(
    (from: number, targetIndex: number, release?: DragReleaseMotion) => {
      if (!isBoardIndex(targetIndex, items.length) || !isBoardIndex(from, items.length)) return;
      const currentItem = requireDefined(items[from], "Missing dragged timeline item");
      if (release) {
        slideFrom.current = prefersReducedMotion() ? null : release.neighborBefore;
        pendingSettle.current = prefersReducedMotion()
          ? null
          : { card: release.dragCard, topBefore: release.dragTopBefore };
      } else {
        prepareSlide(true, listRef.current?.children[from]);
      }
      setItems((prev) => moveItem(prev, from, targetIndex));
      lastRevealed.current = currentItem.id;
      const title = timelineEventTitle(currentItem, locale);
      setAnnouncement(messages.itemMoved(title, targetIndex + 1, items.length));
    },
    [items, locale, messages, prepareSlide]
  );

  useEffect(() => {
    if (!lastMoved) return;
    const { id, direction } = lastMoved;
    const newIndex = items.findIndex((e) => e.id === id);
    if (newIndex !== -1) {
      document.getElementById(focusAfterMoveId(id, newIndex, items.length, direction))?.focus({ preventScroll: true });
    }
    setLastMoved(null);
  }, [items, lastMoved]);

  useLayoutEffect(() => {
    if (lastRevealed.current === null) return;
    const newIndex = items.findIndex((e) => e.id === lastRevealed.current);
    if (newIndex !== -1) listRef.current?.children[newIndex]?.scrollIntoView?.({ block: "nearest" });
    lastRevealed.current = null;
    if (slideFrom.current) slideCards(listRef.current, slideFrom.current);
    if (pendingSettle.current) {
      const { card, topBefore } = pendingSettle.current;
      settleCard(card, topBefore - card.getBoundingClientRect().top);
    }
    slideFrom.current = null;
    pendingSettle.current = null;
  }, [items]);

  return { items, announcement, listRef, moveByButton, moveByDrag };
}
