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

export function revealResult(slot: HTMLElement): void {
  const view = slot.ownerDocument.defaultView;
  if (!view) return;
  const share = shareRow(slot);
  const top = slot.getBoundingClientRect().top;
  const bottom = (share ?? slot).getBoundingClientRect().bottom;
  const visibleBottom = view.innerHeight - bannerHeight(slot.ownerDocument);
  if (top >= 0 && bottom <= visibleBottom) return;
  const behavior: ScrollBehavior = prefersReducedMotion() ? "auto" : "smooth";
  if (top >= 0 && bottom - top <= visibleBottom) (share ?? slot).scrollIntoView?.({ block: "end", behavior });
  else slot.scrollIntoView?.({ block: "start", behavior });
}
