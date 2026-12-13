import { requireDefined } from "../../lib/guards";
import { useCallback, useEffect, useRef } from "preact/hooks";
import type { RefObject } from "preact";
import { isBoardIndex } from "./timeline-board-state";
import {
  autoScrollStep,
  dragOffsetY,
  insertionIndex,
  measureBoardMetrics,
  neighborShift,
  type CardMetric,
} from "./timeline-drag-geometry";
import { cancelCardMotion, cardOffsets, clearCardTransforms, hasActiveSettle, settleCard, shiftCard, slideCards } from "./timeline-slide";
import type { DragReleaseMotion } from "./useTimelineBoardItems";

const DRAG_THRESHOLD_PX = 6;
const TOP_AUTOSCROLL_ZONE_PX = 48;
const BOTTOM_AUTOSCROLL_ZONE_PX = 40;
const MAX_AUTOSCROLL_STEP_PX = 12;
const INTERACTIVE_SELECTOR = 'button, a, input, select, textarea, [role="button"]';
const HANDLE_SELECTOR = ".timeline-drag-handle";

interface DragSession {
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
}

interface UseTimelineBoardDragProps {
  itemCount: number;
  isSubmitted: boolean;
  wrapperRef: RefObject<HTMLDivElement>;
  listRef: RefObject<HTMLOListElement>;
  onReorder?: ((fromIndex: number, toIndex: number) => void) | undefined;
  onMoved: (fromIndex: number, toIndex: number, release?: DragReleaseMotion) => void;
}

function canStartFromTarget(target: EventTarget | null, pointerType: string): boolean {
  if (!(target instanceof Element)) return pointerType !== "touch";
  if (target.closest(INTERACTIVE_SELECTOR)) return false;
  if (pointerType === "touch") return target.closest(HANDLE_SELECTOR) !== null;
  return true;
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

export function useTimelineBoardDrag({
  itemCount,
  isSubmitted,
  wrapperRef,
  listRef,
  onReorder,
  onMoved,
}: UseTimelineBoardDragProps) {
  const sessionRef = useRef<DragSession | null>(null);
  const latestProps = useRef({ itemCount, isSubmitted, onReorder, onMoved });
  latestProps.current = { itemCount, isSubmitted, onReorder, onMoved };

  const stopAutoScroll = useCallback((session: DragSession) => {
    if (session.rafId !== null) {
      cancelAnimationFrame(session.rafId);
      session.rafId = null;
    }
  }, []);

  const updateDragPosition = useCallback(
    (session: DragSession) => {
      const list = listRef.current;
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
      const pointerRelY = session.currentClientY - listTop;
      const nextTarget = insertionIndex(pointerRelY, session.metrics, session.gap);
      if (nextTarget === session.targetIndex) return;

      session.targetIndex = nextTarget;
      const draggedSpan = requireDefined(session.metrics[session.fromIndex], "Missing dragged card metrics").height + session.gap;
      const cards = Array.from(list.children) as HTMLElement[];
      for (const [i, card] of cards.entries()) {
        if (i === session.fromIndex) continue;
        const nextShift = neighborShift(i, session.fromIndex, nextTarget, draggedSpan);
        if (nextShift === session.shifts[i]) continue;
        const top = requireDefined(session.metrics[i], "Missing neighboring card metrics").top;
        const currentVisualY = card.getBoundingClientRect().top - listTop - top;
        session.shifts[i] = nextShift;
        shiftCard(card, currentVisualY, nextShift);
      }
    },
    [listRef],
  );

  const activateDrag = useCallback(
    (session: DragSession) => {
      const list = listRef.current;
      if (!list || session.active) return;
      const cards = Array.from(list.children) as HTMLElement[];
      const visualBefore = cards.map((card) => card.getBoundingClientRect().top);
      clearCardTransforms(list);
      const { metrics, gap } = measureBoardMetrics(list);
      const listTop = list.getBoundingClientRect().top;

      session.active = true;
      session.metrics = metrics;
      session.gap = gap;
      session.shifts = metrics.map(() => 0);

      wrapperRef.current?.classList.add("is-dragging");
      session.card.classList.add("is-dragging");
      window.getSelection?.()?.removeAllRanges?.();

      for (const [i, card] of cards.entries()) {
        if (i === session.fromIndex) continue;
        const fromY = requireDefined(visualBefore[i], "Missing card position") - listTop - requireDefined(metrics[i], "Missing card metrics").top;
        if (Math.abs(fromY) >= 0.5) shiftCard(card, fromY, 0);
      }
      updateDragPosition(session);
    },
    [listRef, updateDragPosition, wrapperRef],
  );

  const ensureAutoScroll = useCallback(
    (session: DragSession) => {
      if (!session.active) return;
      const step = autoScrollStep(
        session.currentClientY,
        window.innerHeight,
        TOP_AUTOSCROLL_ZONE_PX,
        BOTTOM_AUTOSCROLL_ZONE_PX,
        MAX_AUTOSCROLL_STEP_PX,
      );
      if (step === 0) {
        stopAutoScroll(session);
        return;
      }
      if (session.rafId !== null) return;
      session.lastRafTime = performance.now();
      const tick = (now: number) => {
        if (sessionRef.current !== session || !session.active) {
          session.rafId = null;
          return;
        }
        const currentStep = autoScrollStep(
          session.currentClientY,
          window.innerHeight,
          TOP_AUTOSCROLL_ZONE_PX,
          BOTTOM_AUTOSCROLL_ZONE_PX,
          MAX_AUTOSCROLL_STEP_PX,
        );
        if (currentStep === 0) {
          session.rafId = null;
          return;
        }
        const elapsed = Math.min(40, Math.max(8, now - session.lastRafTime));
        session.lastRafTime = now;
        const scaled = Math.trunc(currentStep * (elapsed / 16.67)) || Math.sign(currentStep);
        const beforeScroll = window.scrollY;
        window.scrollBy(0, scaled);
        if (window.scrollY !== beforeScroll) updateDragPosition(session);
        session.rafId = requestAnimationFrame(tick);
      };
      session.rafId = requestAnimationFrame(tick);
    },
    [stopAutoScroll, updateDragPosition],
  );

  const listenersRef = useRef<{
    move: (e: PointerEvent) => void;
    up: (e: PointerEvent) => void;
    cancel: (e: PointerEvent) => void;
    keyDown: (e: KeyboardEvent) => void;
    scroll: () => void;
  } | null>(null);

  const detachWindowListeners = useCallback(() => {
    const active = listenersRef.current;
    if (!active) return;
    window.removeEventListener("pointermove", active.move);
    window.removeEventListener("pointerup", active.up);
    window.removeEventListener("pointercancel", active.cancel);
    window.removeEventListener("keydown", active.keyDown);
    window.removeEventListener("scroll", active.scroll);
    listenersRef.current = null;
  }, []);

  const finishDrag = useCallback(
    (session: DragSession, cancelled: boolean) => {
      if (sessionRef.current !== session) return;
      stopAutoScroll(session);
      detachWindowListeners();
      releasePointer(session.card, session.pointerId);
      sessionRef.current = null;

      const list = listRef.current;
      if (!session.active) {
        if (Math.abs(session.initialOffsetY) >= 0.5) settleCard(session.card, session.initialOffsetY);
        return;
      }

      const dragTopBefore = session.card.getBoundingClientRect().top;
      const neighborBefore = cardOffsets(list, session.card);

      wrapperRef.current?.classList.remove("is-dragging");
      session.card.classList.remove("is-dragging");
      clearCardTransforms(list);

      const { itemCount: count, onMoved: move, onReorder: reorder } = latestProps.current;
      const targetIndex = cancelled ? session.fromIndex : session.targetIndex;
      if (
        !cancelled &&
        targetIndex !== session.fromIndex &&
        isBoardIndex(session.fromIndex, count) &&
        isBoardIndex(targetIndex, count)
      ) {
        move(session.fromIndex, targetIndex, {
          dragCard: session.card,
          dragTopBefore,
          neighborBefore,
        });
        reorder?.(session.fromIndex, targetIndex);
        return;
      }

      slideCards(list, neighborBefore);
      settleCard(session.card, dragTopBefore - session.card.getBoundingClientRect().top);
    },
    [detachWindowListeners, listRef, stopAutoScroll, wrapperRef],
  );

  const handlePointerDown = useCallback(
    (index: number, e: PointerEvent) => {
      if (latestProps.current.isSubmitted || sessionRef.current !== null) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (!canStartFromTarget(e.target, e.pointerType)) return;
      const list = listRef.current;
      const card = list?.children[index] as HTMLElement | undefined;
      if (!card) return;

      const pointerId = e.pointerId ?? 0;
      let initialOffsetY = 0;
      const caughtMidSettle = hasActiveSettle(card);
      if (caughtMidSettle) {
        const visualTop = card.getBoundingClientRect().top;
        cancelCardMotion(card);
        card.style.transform = "";
        initialOffsetY = visualTop - card.getBoundingClientRect().top;
        card.style.transform = `translateY(${initialOffsetY}px)`;
      }

      capturePointer(card, pointerId);
      const session: DragSession = {
        pointerId,
        fromIndex: index,
        card,
        startClientX: e.clientX,
        startClientY: e.clientY,
        currentClientY: e.clientY,
        startScrollY: window.scrollY,
        initialOffsetY,
        active: false,
        metrics: [],
        gap: 0,
        targetIndex: index,
        shifts: [],
        rafId: null,
        lastRafTime: 0,
      };
      sessionRef.current = session;

      const move = (ev: PointerEvent) => {
        if ((ev.pointerId ?? 0) !== session.pointerId) return;
        session.currentClientY = ev.clientY;
        if (!session.active) {
          const dist = Math.hypot(ev.clientX - session.startClientX, ev.clientY - session.startClientY);
          if (dist < DRAG_THRESHOLD_PX) return;
          activateDrag(session);
        } else {
          updateDragPosition(session);
        }
        ensureAutoScroll(session);
      };
      const up = (ev: PointerEvent) => {
        if ((ev.pointerId ?? 0) !== session.pointerId) return;
        finishDrag(session, false);
      };
      const cancel = (ev: PointerEvent) => {
        if ((ev.pointerId ?? 0) !== session.pointerId) return;
        finishDrag(session, true);
      };
      const keyDown = (ev: KeyboardEvent) => {
        if (ev.key !== "Escape") return;
        ev.preventDefault();
        finishDrag(session, true);
      };
      const scroll = () => {
        if (session.active) updateDragPosition(session);
      };

      listenersRef.current = { move, up, cancel, keyDown, scroll };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      window.addEventListener("keydown", keyDown);
      window.addEventListener("scroll", scroll, { passive: true });

      if (caughtMidSettle) activateDrag(session);
    },
    [activateDrag, ensureAutoScroll, finishDrag, listRef, updateDragPosition],
  );

  useEffect(() => {
    if (isSubmitted && sessionRef.current) finishDrag(sessionRef.current, true);
  }, [finishDrag, isSubmitted]);

  useEffect(() => {
    return () => {
      if (sessionRef.current) finishDrag(sessionRef.current, true);
    };
  }, [finishDrag]);

  return { handlePointerDown };
}
