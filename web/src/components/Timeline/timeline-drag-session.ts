import type { RefObject } from "preact";
import { requireDefined } from "../../lib/guards";
import { isBoardIndex } from "./timeline-board-state";
import { attachDragListeners, ensureAutoScroll, stopAutoScroll } from "./timeline-drag-autoscroll";
import {
  dragOffsetY,
  insertionIndex,
  measureBoardMetrics,
  neighborShift,
  type CardMetric,
} from "./timeline-drag-geometry";
import {
  cancelCardMotion,
  cardOffsets,
  clearCardTransforms,
  hasActiveSettle,
  settleCard,
  shiftCard,
  slideCards,
} from "./timeline-slide";
import type { DragReleaseMotion } from "./useTimelineBoardItems";

const DRAG_THRESHOLD_PX = 6;
const INTERACTIVE_SELECTOR = 'button, a, input, select, textarea, [role="button"]';
const HANDLE_SELECTOR = ".timeline-drag-handle";

export interface DragSession {
  pointerId: number;
  fromIndex: number;
  card: HTMLElement;
  startClientX: number;
  startClientY: number;
  currentClientY: number;
  startScrollY: number;
  initialOffsetY: number;
  active: boolean;
  metrics: CardMetric[];
  gap: number;
  targetIndex: number;
  shifts: number[];
  rafId: number | null;
  lastRafTime: number;
  detachListeners: (() => void) | null;
}

export interface FinishDragContext {
  itemCount: number;
  list: HTMLElement | null;
  wrapper: HTMLElement | null;
  onReorder?: ((fromIndex: number, toIndex: number) => void) | undefined;
  onMoved: (fromIndex: number, toIndex: number, release?: DragReleaseMotion) => void;
}

export interface StartDragContext {
  index: number;
  event: PointerEvent;
  listRef: RefObject<HTMLOListElement>;
  wrapperRef: RefObject<HTMLDivElement>;
  isCurrentSession: (session: DragSession) => boolean;
  onEnd: (session: DragSession, cancelled: boolean) => void;
}

function canStartDrag(e: PointerEvent): boolean {
  if (e.pointerType === "mouse" && e.button !== 0) return false;
  if (!(e.target instanceof Element)) return e.pointerType !== "touch";
  if (e.target.closest(INTERACTIVE_SELECTOR)) return false;
  if (e.pointerType === "touch") return e.target.closest(HANDLE_SELECTOR) !== null;
  return true;
}

function cardAtIndex(list: HTMLElement | null, index: number): HTMLElement | undefined {
  const child = list?.children[index];
  return child instanceof HTMLElement ? child : undefined;
}

function listCardElements(list: HTMLElement): HTMLElement[] {
  return Array.from(list.children).filter((child): child is HTMLElement => child instanceof HTMLElement);
}

function capturePointer(element: HTMLElement, pointerId: number): void {
  try {
    element.setPointerCapture?.(pointerId);
  } catch {
  }
}

function releasePointer(element: HTMLElement, pointerId: number): void {
  try {
    if (element.hasPointerCapture?.(pointerId)) element.releasePointerCapture(pointerId);
  } catch {
  }
}

function captureMidSettleOffset(card: HTMLElement): { initialOffsetY: number; caughtMidSettle: boolean } {
  if (!hasActiveSettle(card)) return { initialOffsetY: 0, caughtMidSettle: false };
  const visualTop = card.getBoundingClientRect().top;
  cancelCardMotion(card);
  card.style.transform = "";
  const initialOffsetY = visualTop - card.getBoundingClientRect().top;
  card.style.transform = `translateY(${initialOffsetY}px)`;
  return { initialOffsetY, caughtMidSettle: true };
}

function shiftNeighbors(session: DragSession, list: HTMLElement, listTop: number, nextTarget: number): void {
  const draggedSpan = requireDefined(session.metrics[session.fromIndex], "Missing dragged card metrics").height + session.gap;
  for (const [i, card] of listCardElements(list).entries()) {
    if (i === session.fromIndex) continue;
    const nextShift = neighborShift(i, session.fromIndex, nextTarget, draggedSpan);
    if (nextShift === session.shifts[i]) continue;
    const top = requireDefined(session.metrics[i], "Missing neighboring card metrics").top;
    const currentVisualY = card.getBoundingClientRect().top - listTop - top;
    session.shifts[i] = nextShift;
    shiftCard(card, currentVisualY, nextShift);
  }
}

function updateDragPosition(session: DragSession, list: HTMLElement | null): void {
  if (!list || !session.active) return;
  const offsetY = dragOffsetY(
    session.initialOffsetY,
    session.currentClientY,
    session.startClientY,
    window.scrollY,
    session.startScrollY,
  );
  session.card.style.transform = `translateY(${offsetY}px)`;

  const listTop = list.getBoundingClientRect().top;
  const nextTarget = insertionIndex(session.currentClientY - listTop, session.metrics, session.gap);
  if (nextTarget === session.targetIndex) return;

  session.targetIndex = nextTarget;
  shiftNeighbors(session, list, listTop, nextTarget);
}

function activateDragSession(session: DragSession, list: HTMLElement | null, wrapper: HTMLElement | null): void {
  if (!list || session.active) return;
  const cards = listCardElements(list);
  const visualBefore = cards.map((card) => card.getBoundingClientRect().top);
  clearCardTransforms(list);
  const { metrics, gap } = measureBoardMetrics(list);
  const listTop = list.getBoundingClientRect().top;

  session.active = true;
  session.metrics = metrics;
  session.gap = gap;
  session.shifts = metrics.map(() => 0);

  wrapper?.classList.add("is-dragging");
  session.card.classList.add("is-dragging");
  window.getSelection?.()?.removeAllRanges?.();

  for (const [i, card] of cards.entries()) {
    if (i === session.fromIndex) continue;
    const fromY =
      requireDefined(visualBefore[i], "Missing card position") -
      listTop -
      requireDefined(metrics[i], "Missing card metrics").top;
    if (Math.abs(fromY) >= 0.5) shiftCard(card, fromY, 0);
  }
  updateDragPosition(session, list);
}

function handlePointerMove(session: DragSession, ev: PointerEvent, context: StartDragContext): void {
  session.currentClientY = ev.clientY;
  if (session.active) {
    updateDragPosition(session, context.listRef.current);
  } else {
    const dist = Math.hypot(ev.clientX - session.startClientX, ev.clientY - session.startClientY);
    if (dist < DRAG_THRESHOLD_PX) return;
    activateDragSession(session, context.listRef.current, context.wrapperRef.current);
  }
  ensureAutoScroll(
    session,
    () => context.isCurrentSession(session),
    () => updateDragPosition(session, context.listRef.current),
  );
}

export function startDragSession(context: StartDragContext): DragSession | null {
  const { index, event, listRef, wrapperRef } = context;
  if (!canStartDrag(event)) return null;
  const card = cardAtIndex(listRef.current, index);
  if (!card) return null;

  const { initialOffsetY, caughtMidSettle } = captureMidSettleOffset(card);
  const pointerId = event.pointerId ?? 0;
  capturePointer(card, pointerId);

  const session: DragSession = {
    pointerId,
    fromIndex: index,
    card,
    startClientX: event.clientX,
    startClientY: event.clientY,
    currentClientY: event.clientY,
    startScrollY: window.scrollY,
    initialOffsetY,
    active: false,
    metrics: [],
    gap: 0,
    targetIndex: index,
    shifts: [],
    rafId: null,
    lastRafTime: 0,
    detachListeners: null,
  };

  session.detachListeners = attachDragListeners(pointerId, session, {
    onMove: (ev) => handlePointerMove(session, ev, context),
    onEnd: (cancelled) => context.onEnd(session, cancelled),
    onScroll: () => updateDragPosition(session, listRef.current),
  });

  if (caughtMidSettle) activateDragSession(session, listRef.current, wrapperRef.current);
  return session;
}

export function finishDragSession(session: DragSession, cancelled: boolean, context: FinishDragContext): void {
  stopAutoScroll(session);
  session.detachListeners?.();
  session.detachListeners = null;
  releasePointer(session.card, session.pointerId);

  if (!session.active) {
    if (Math.abs(session.initialOffsetY) >= 0.5) settleCard(session.card, session.initialOffsetY);
    return;
  }

  const dragTopBefore = session.card.getBoundingClientRect().top;
  const neighborBefore = cardOffsets(context.list, session.card);

  context.wrapper?.classList.remove("is-dragging");
  session.card.classList.remove("is-dragging");
  clearCardTransforms(context.list);

  const targetIndex = cancelled ? session.fromIndex : session.targetIndex;
  const shouldCommit =
    !cancelled &&
    targetIndex !== session.fromIndex &&
    isBoardIndex(session.fromIndex, context.itemCount) &&
    isBoardIndex(targetIndex, context.itemCount);

  if (shouldCommit) {
    context.onMoved(session.fromIndex, targetIndex, {
      dragCard: session.card,
      dragTopBefore,
      neighborBefore,
    });
    context.onReorder?.(session.fromIndex, targetIndex);
    return;
  }

  slideCards(context.list, neighborBefore);
  settleCard(session.card, dragTopBefore - session.card.getBoundingClientRect().top);
}
