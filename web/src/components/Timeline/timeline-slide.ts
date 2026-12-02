const SLIDE_ID = "timeline-card-slide";

export type CardOffsets = Map<Element, number>;

function cardsOf(list: HTMLElement | null): Element[] {
  return list ? Array.from(list.children) : [];
}

function animationsOf(card: Element): Animation[] {
  return typeof card.getAnimations === "function" ? card.getAnimations() : [];
}

function isTransformTransition(animation: Animation): boolean {
  return typeof CSSTransition !== "undefined" && animation instanceof CSSTransition && animation.transitionProperty === "transform";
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
      if (animation.id === SLIDE_ID) animation.cancel();
    }
  }
}

function milliseconds(time: string): number {
  const value = parseFloat(time);
  return /\dms$/.test(time.trim()) ? value : value * 1000;
}

function slideTiming(): KeyframeAnimationOptions | null {
  const tokens = getComputedStyle(document.documentElement);
  const duration = milliseconds(tokens.getPropertyValue("--duration-ui"));
  const easing = tokens.getPropertyValue("--ease-in-out").trim();
  if (!(duration > 0) || !easing) return null;
  return { id: SLIDE_ID, duration, easing };
}

export function slideCards(list: HTMLElement | null, before: CardOffsets): void {
  const cards = cardsOf(list).filter((card) => before.has(card) && typeof card.animate === "function");
  const timing = cards.length > 0 ? slideTiming() : null;
  if (!timing) return;
  for (const card of cards) {
    for (const animation of animationsOf(card)) {
      if (isTransformTransition(animation)) animation.cancel();
    }
  }
  const moves = cards.map((card) => ({ card, dy: before.get(card)! - card.getBoundingClientRect().top }));
  for (const { card, dy } of moves) {
    if (Math.abs(dy) >= 0.5) card.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], timing);
  }
}
