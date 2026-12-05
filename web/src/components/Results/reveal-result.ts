import { prefersReducedMotion } from "../../lib/motion";

const SHARE_ROW = ".end-actions-main";

function shareRow(slot: HTMLElement): HTMLElement | null {
  for (let el = slot.parentElement; el; el = el.parentElement) {
    const row = el.querySelector<HTMLElement>(SHARE_ROW);
    if (row) return row;
  }
  return null;
}

function bannerHeight(doc: Document): number {
  return parseFloat(getComputedStyle(doc.documentElement).getPropertyValue("--consent-banner-height")) || 0;
}

function visibleBand(view: Window, doc: Document): { top: number; bottom: number } {
  const layoutBottom = view.innerHeight - bannerHeight(doc);
  const visual = view.visualViewport;
  if (!visual) return { top: 0, bottom: layoutBottom };
  return { top: visual.offsetTop, bottom: Math.min(layoutBottom, visual.offsetTop + visual.height) };
}

function reveal(slot: HTMLElement, view: Window): void {
  if (!slot.isConnected) return;
  const share = shareRow(slot);
  const top = slot.getBoundingClientRect().top;
  const bottom = (share ?? slot).getBoundingClientRect().bottom;
  const band = visibleBand(view, slot.ownerDocument);
  if (top >= band.top && bottom <= band.bottom) return;
  const behavior: ScrollBehavior = prefersReducedMotion() ? "auto" : "smooth";
  if (top >= band.top && bottom - top <= band.bottom - band.top) (share ?? slot).scrollIntoView?.({ block: "end", behavior });
  else slot.scrollIntoView?.({ block: "start", behavior });
}

export function revealResult(slot: HTMLElement): () => void {
  const view = slot.ownerDocument.defaultView;
  if (!view) return () => {};
  const frame = view.requestAnimationFrame(() => reveal(slot, view));
  return () => view.cancelAnimationFrame(frame);
}
