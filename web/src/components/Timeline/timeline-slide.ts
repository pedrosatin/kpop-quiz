import { prefersReducedMotion } from "../../lib/motion";

const SLIDE_ID = "timeline-card-slide";
const SETTLE_ID = "timeline-card-settle";

export type CardOffsets = Map<Element, number>;

function cardsOf(list: HTMLElement | null): HTMLElement[] {
  return list ? (Array.from(list.children) as HTMLElement[]) : [];
}

function animationsOf(card: Element): Animation[] {
  return typeof card.getAnimations === "function" ? card.getAnimations() : [];
}

function isTransformTransition(animation: Animation): boolean {
  return typeof CSSTransition !== "undefined" && animation instanceof CSSTransition && animation.transitionProperty === "transform";
}

export function cancelCardMotion(card: Element): void {
  for (const animation of animationsOf(card)) {
    if (animation.id === SLIDE_ID || animation.id === SETTLE_ID || isTransformTransition(animation)) {
      animation.cancel();
    }
  }
}

export function hasActiveSettle(card: Element): boolean {
  return animationsOf(card).some(
    (animation) => animation.id === SETTLE_ID && (animation.playState === "running" || animation.playState === "paused"),
  );
}

export function cardOffsets(list: HTMLElement | null, skip?: Element): CardOffsets {
  const offsets: CardOffsets = new Map();
  for (const card of cardsOf(list)) {
    if (card !== skip) offsets.set(card, card.getBoundingClientRect().top);
  }
  return offsets;
}

export function stopSlides(list: HTMLElement | null): void {
  for (const card of cardsOf(list)) {
    for (const animation of animationsOf(card)) {
      if (animation.id === SLIDE_ID || animation.id === SETTLE_ID) animation.cancel();
    }
  }
}

export function clearCardTransforms(list: HTMLElement | null): void {
  for (const card of cardsOf(list)) {
    cancelCardMotion(card);
    card.style.transform = "";
  }
}

function milliseconds(time: string): number {
  const value = parseFloat(time);
  return /\dms$/.test(time.trim()) ? value : value * 1000;
}

function motionTiming(id: string, easingVar: string): KeyframeAnimationOptions | null {
  const tokens = getComputedStyle(document.documentElement);
  const duration = milliseconds(tokens.getPropertyValue("--duration-ui"));
  const easing = tokens.getPropertyValue(easingVar).trim();
  if (!(duration > 0) || !easing) return null;
  return { id, duration, easing };
}

export function slideCards(list: HTMLElement | null, before: CardOffsets): void {
  if (prefersReducedMotion()) return;
  const cards = cardsOf(list).filter((card) => before.has(card) && typeof card.animate === "function");
  const timing = cards.length > 0 ? motionTiming(SLIDE_ID, "--ease-in-out") : null;
  if (!timing) return;
  for (const card of cards) {
    for (const animation of animationsOf(card)) {
      if (isTransformTransition(animation)) animation.cancel();
    }
  }
  const moves = cards.flatMap((card) => {
    const top = before.get(card);
    return top === undefined ? [] : [{ card, dy: top - card.getBoundingClientRect().top }];
  });
  for (const { card, dy } of moves) {
    if (Math.abs(dy) >= 0.5) card.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], timing);
  }
}

export function shiftCard(card: HTMLElement, fromY: number, toY: number): void {
  cancelCardMotion(card);
  card.style.transform = toY === 0 ? "" : `translateY(${toY}px)`;
  if (prefersReducedMotion() || typeof card.animate !== "function" || Math.abs(fromY - toY) < 0.5) return;
  const timing = motionTiming(SLIDE_ID, "--ease-in-out");
  if (!timing) return;
  card.animate(
    [{ transform: `translateY(${fromY}px)` }, { transform: toY === 0 ? "none" : `translateY(${toY}px)` }],
    timing,
  );
}

export function settleCard(card: HTMLElement, dy: number): void {
  cancelCardMotion(card);
  card.style.transform = "";
  if (prefersReducedMotion() || typeof card.animate !== "function" || Math.abs(dy) < 0.5) return;
  const timing = motionTiming(SETTLE_ID, "--ease-out");
  if (!timing) return;
  card.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], timing);
}
