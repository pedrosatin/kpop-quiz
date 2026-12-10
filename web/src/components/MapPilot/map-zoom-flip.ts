import type { MapRect } from "./map-pilot-geometry";

export interface ScreenRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface FitPlacement {
  k: number;
  ox: number;
  oy: number;
}

/** Screen placement of a viewBox inside an SVG client rect (xMidYMid meet). */
export function placeView(view: MapRect, rect: ScreenRect): FitPlacement {
  const k = Math.min(rect.width / view.width, rect.height / view.height);
  return {
    k,
    ox: rect.left + (rect.width - view.width * k) / 2,
    oy: rect.top + (rect.height - view.height * k) / 2,
  };
}

/**
 * FLIP transform that paints the previous view where it was, while the SVG
 * already has the new viewBox and client rect. Origin is transform-origin 0 0.
 */
export function flipTransform(
  previousView: MapRect,
  previousRect: ScreenRect,
  nextView: MapRect,
  nextRect: ScreenRect,
): { tx: number; ty: number; s: number } {
  const previous = placeView(previousView, previousRect);
  const next = placeView(nextView, nextRect);
  const s = previous.k / next.k;
  return {
    tx: previous.ox + (nextView.x - previousView.x) * previous.k - next.ox * s - nextRect.left * (1 - s),
    ty: previous.oy + (nextView.y - previousView.y) * previous.k - next.oy * s - nextRect.top * (1 - s),
    s,
  };
}

function milliseconds(time: string): number {
  const value = parseFloat(time);
  return /\dms$/.test(time.trim()) ? value : value * 1000;
}

/** Same token read as timeline-slide motionTiming, with --ease-out for zoom. */
export function zoomMotionTiming(): KeyframeAnimationOptions | null {
  const tokens = getComputedStyle(document.documentElement);
  const duration = milliseconds(tokens.getPropertyValue("--duration-ui"));
  const easing = tokens.getPropertyValue("--ease-out").trim();
  if (!(duration > 0) || !easing) return null;
  return { id: "map-zoom-flip", duration, easing };
}

export function sameMapRect(a: MapRect, b: MapRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

export function copyScreenRect(rect: DOMRectReadOnly): ScreenRect {
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}
