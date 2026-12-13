import { autoScrollStep } from "./timeline-drag-geometry";

const TOP_AUTOSCROLL_ZONE_PX = 48;
const BOTTOM_AUTOSCROLL_ZONE_PX = 40;
const MAX_AUTOSCROLL_STEP_PX = 12;

export interface AutoScrollState {
  currentClientY: number;
  active: boolean;
  rafId: number | null;
  lastRafTime: number;
}

export interface DragListenerHandlers {
  onMove: (ev: PointerEvent) => void;
  onEnd: (cancelled: boolean) => void;
  onScroll: () => void;
}

export function stopAutoScroll(state: AutoScrollState): void {
  if (state.rafId !== null) {
    cancelAnimationFrame(state.rafId);
    state.rafId = null;
  }
}

function viewportAutoScrollStep(clientY: number): number {
  return autoScrollStep(
    clientY,
    window.innerHeight,
    TOP_AUTOSCROLL_ZONE_PX,
    BOTTOM_AUTOSCROLL_ZONE_PX,
    MAX_AUTOSCROLL_STEP_PX,
  );
}

export function ensureAutoScroll(
  state: AutoScrollState,
  isCurrentSession: () => boolean,
  onScrollMoved: () => void,
): void {
  if (!state.active || viewportAutoScrollStep(state.currentClientY) === 0) {
    stopAutoScroll(state);
    return;
  }
  if (state.rafId !== null) return;
  state.lastRafTime = performance.now();
  const tick = (now: number) => {
    const step = isCurrentSession() && state.active ? viewportAutoScrollStep(state.currentClientY) : 0;
    if (step === 0) {
      state.rafId = null;
      return;
    }
    const elapsed = Math.min(40, Math.max(8, now - state.lastRafTime));
    state.lastRafTime = now;
    const scaled = Math.trunc(step * (elapsed / 16.67)) || Math.sign(step);
    const beforeScroll = window.scrollY;
    window.scrollBy(0, scaled);
    if (window.scrollY !== beforeScroll) onScrollMoved();
    state.rafId = requestAnimationFrame(tick);
  };
  state.rafId = requestAnimationFrame(tick);
}

export function attachDragListeners(pointerId: number, state: AutoScrollState, handlers: DragListenerHandlers): () => void {
  const move = (ev: PointerEvent) => {
    if ((ev.pointerId ?? 0) === pointerId) handlers.onMove(ev);
  };
  const up = (ev: PointerEvent) => {
    if ((ev.pointerId ?? 0) === pointerId) handlers.onEnd(false);
  };
  const cancel = (ev: PointerEvent) => {
    if ((ev.pointerId ?? 0) === pointerId) handlers.onEnd(true);
  };
  const keyDown = (ev: KeyboardEvent) => {
    if (ev.key !== "Escape") return;
    ev.preventDefault();
    handlers.onEnd(true);
  };
  const scroll = () => {
    if (state.active) handlers.onScroll();
  };

  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", up);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", keyDown);
  window.addEventListener("scroll", scroll, { passive: true });

  return () => {
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", up);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", keyDown);
    window.removeEventListener("scroll", scroll);
  };
}
