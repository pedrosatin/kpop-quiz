import type { RefObject } from "preact";
import { useCallback, useLayoutEffect, useRef } from "preact/hooks";
import { prefersReducedMotion } from "../../lib/motion";
import type { MapRect } from "./map-pilot-geometry";
import {
  copyScreenRect,
  flipTransform,
  sameMapRect,
  zoomMotionTiming,
  type ScreenRect,
} from "./map-zoom-flip";

interface FlipSnapshot {
  view: MapRect;
  rect: ScreenRect;
}

interface FlipRefs {
  snapshot: { current: FlipSnapshot | null };
  origin: { current: FlipSnapshot | null };
  anim: { current: Animation | null };
  timer: { current: ReturnType<typeof setTimeout> | null };
}

function clearFlipTimer(timerRef: { current: ReturnType<typeof setTimeout> | null }): void {
  if (timerRef.current !== null) {
    clearTimeout(timerRef.current);
    timerRef.current = null;
  }
}

function endAnimation(anim: Animation): void {
  try {
    anim.finish();
  } catch {
    anim.cancel();
  }
}

function resetFlipStyles(svgEl: SVGSVGElement): void {
  svgEl.style.overflow = "";
  svgEl.style.transformOrigin = "";
}

function clearFlip(svgEl: SVGSVGElement, refs: FlipRefs): void {
  clearFlipTimer(refs.timer);
  refs.anim.current?.cancel();
  refs.anim.current = null;
  refs.origin.current = null;
  resetFlipStyles(svgEl);
}

function scheduleFlipFinish(
  svgEl: SVGSVGElement,
  refs: FlipRefs,
  anim: Animation,
  remainingMs: number,
): void {
  clearFlipTimer(refs.timer);
  // WAAPI ignores Playwright's installed clock; a timeout does not, so the
  // zoom-guard fastForward in e2e finishes the FLIP before targets are measured.
  refs.timer.current = setTimeout(() => {
    refs.timer.current = null;
    if (refs.anim.current !== anim) return;
    endAnimation(anim);
  }, remainingMs);
  anim.finished
    .then(() => {
      if (refs.anim.current !== anim) return;
      clearFlipTimer(refs.timer);
      refs.anim.current = null;
      refs.origin.current = null;
      resetFlipStyles(svgEl);
    })
    .catch(() => {});
}

function computeFlipKeyframes(
  origin: FlipSnapshot,
  nextView: MapRect,
  nextRect: ScreenRect,
): Keyframe[] | null {
  const { tx, ty, s } = flipTransform(origin.view, origin.rect, nextView, nextRect);
  // A zero-size rect (display:none) yields k = 0 and NaN transforms.
  if (!Number.isFinite(s) || s <= 0 || !Number.isFinite(tx) || !Number.isFinite(ty)) return null;
  return [{ transform: `translate(${tx}px, ${ty}px) scale(${s})` }, { transform: "none" }];
}

function startFlipAnimation(
  svgEl: SVGSVGElement,
  refs: FlipRefs,
  params: { origin: FlipSnapshot; nextView: MapRect; nextRect: ScreenRect; elapsed: number },
): void {
  const timing = zoomMotionTiming();
  if (!timing || typeof svgEl.animate !== "function") return;
  const keyframes = computeFlipKeyframes(params.origin, params.nextView, params.nextRect);
  if (!keyframes) return;

  svgEl.style.overflow = "visible";
  svgEl.style.transformOrigin = "0 0";
  const anim = svgEl.animate(keyframes, timing);
  anim.currentTime = params.elapsed;
  refs.anim.current = anim;

  const duration = typeof timing.duration === "number" ? timing.duration : 200;
  const remaining = Math.max(0, duration - params.elapsed);
  scheduleFlipFinish(svgEl, refs, anim, remaining);
}

function resolveFlipOrigin(
  refs: FlipRefs,
  canFlip: boolean,
  player: boolean,
): { origin: FlipSnapshot; startFresh: boolean } | null {
  if (!canFlip) return null;
  if (player && refs.snapshot.current) {
    return { origin: refs.snapshot.current, startFresh: true };
  }
  if (refs.anim.current && refs.origin.current) {
    return { origin: refs.origin.current, startFresh: false };
  }
  return null;
}

function syncFlipEffect(
  svgEl: SVGSVGElement,
  refs: FlipRefs,
  nextView: MapRect,
  player: boolean,
): void {
  const previous = refs.snapshot.current;
  const viewChanged = !previous || !sameMapRect(previous.view, nextView);
  const canFlip = viewChanged && !prefersReducedMotion();
  const resolved = resolveFlipOrigin(refs, canFlip, player);

  if (resolved) {
    refs.origin.current = resolved.origin;
    // A fresh player gesture starts the FLIP at 0: the previous animation was
    // just finished/cancelled, and its currentTime (already at the duration)
    // would make the new FLIP end instantly.
    const elapsed = resolved.startFresh
      ? 0
      : typeof refs.anim.current?.currentTime === "number"
        ? refs.anim.current.currentTime
        : 0;
    // Cancel before measuring: getBoundingClientRect follows the FLIP transform.
    refs.anim.current?.cancel();
    refs.anim.current = null;
    const nextRect = copyScreenRect(svgEl.getBoundingClientRect());
    startFlipAnimation(svgEl, refs, { origin: resolved.origin, nextView, nextRect, elapsed });
    refs.snapshot.current = { view: nextView, rect: nextRect };
    return;
  }

  if (viewChanged) clearFlip(svgEl, refs);
  if (!refs.anim.current) {
    refs.snapshot.current = { view: nextView, rect: copyScreenRect(svgEl.getBoundingClientRect()) };
  }
}

export function useMapZoomFlip(
  svg: RefObject<SVGSVGElement>,
  nextView: MapRect,
  takePlayerZoom: () => boolean,
): () => void {
  const snapshot = useRef<FlipSnapshot | null>(null);
  const origin = useRef<FlipSnapshot | null>(null);
  const anim = useRef<Animation | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const finishFlip = useCallback(() => {
    clearFlipTimer(timer);
    if (anim.current) endAnimation(anim.current);
    // The snapshot rect is viewport-relative and goes stale after scrolling;
    // a player gesture refreshes it before starting the next FLIP.
    if (snapshot.current && svg.current) {
      snapshot.current = {
        view: snapshot.current.view,
        rect: copyScreenRect(svg.current.getBoundingClientRect()),
      };
    }
  }, [svg]);

  useLayoutEffect(() => {
    const el = svg.current;
    // Consume the flag even when the view did not change, so a marked gesture
    // cannot leak into a later non-player change (reveal, keyboard focus).
    const player = takePlayerZoom();
    if (!el) return undefined;
    const refs: FlipRefs = { snapshot, origin, anim, timer };
    syncFlipEffect(el, refs, nextView, player);
    return () => {
      clearFlipTimer(timer);
    };
  }, [svg, nextView, takePlayerZoom]);

  return finishFlip;
}
