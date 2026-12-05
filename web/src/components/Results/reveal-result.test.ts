import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revealResult } from "./reveal-result";

type Box = { top: number; bottom: number };

let calls: Array<{ target: string; options: ScrollIntoViewOptions | undefined }>;

function setup(card: Box, share: Box, { reduced = false, height = 800 } = {}) {
  document.body.innerHTML = `<div class="game-actions"><div class="result-card-slot"></div><div class="end-actions"><div class="end-actions-main"></div></div></div>`;
  const slot = document.querySelector<HTMLElement>(".result-card-slot")!;
  const row = document.querySelector<HTMLElement>(".end-actions-main")!;
  const box = ({ top, bottom }: Box) => () => ({ top, bottom, height: bottom - top, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
  slot.getBoundingClientRect = box(card);
  row.getBoundingClientRect = box(share);
  vi.stubGlobal("innerHeight", height);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query === "(prefers-reduced-motion: reduce)" }) as MediaQueryList);
  return slot;
}

beforeEach(() => {
  calls = [];
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    value(this: Element, options?: ScrollIntoViewOptions) {
      calls.push({ target: this.className, options });
    },
  });
});

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  document.documentElement.style.removeProperty("--consent-banner-height");
  vi.unstubAllGlobals();
});

describe("revealResult", () => {
  it("leaves the page alone when the card and the share row are on screen", () => {
    revealResult(setup({ top: 300, bottom: 600 }, { top: 610, bottom: 660 }));
    expect(calls).toEqual([]);
  });

  it("scrolls the share row up to the foot of the screen when the card sits below the fold", () => {
    revealResult(setup({ top: 700, bottom: 1000 }, { top: 1010, bottom: 1060 }));
    expect(calls).toEqual([{ target: "end-actions-main", options: { block: "end", behavior: "smooth" } }]);
  });

  it("counts the consent banner as off screen", () => {
    document.documentElement.style.setProperty("--consent-banner-height", "120px");
    revealResult(setup({ top: 300, bottom: 600 }, { top: 610, bottom: 720 }));
    expect(calls).toEqual([{ target: "end-actions-main", options: { block: "end", behavior: "smooth" } }]);
  });

  it("puts the top of the card at the top when the card and the row do not fit together", () => {
    revealResult(setup({ top: 500, bottom: 1200 }, { top: 1210, bottom: 1260 }, { height: 700 }));
    expect(calls).toEqual([{ target: "result-card-slot", options: { block: "start", behavior: "smooth" } }]);
  });

  it("brings back a card scrolled past the top", () => {
    revealResult(setup({ top: -200, bottom: 100 }, { top: 110, bottom: 160 }));
    expect(calls).toEqual([{ target: "result-card-slot", options: { block: "start", behavior: "smooth" } }]);
  });

  it("jumps without smooth scrolling under reduced motion", () => {
    revealResult(setup({ top: 700, bottom: 1000 }, { top: 1010, bottom: 1060 }, { reduced: true }));
    expect(calls).toEqual([{ target: "end-actions-main", options: { block: "end", behavior: "auto" } }]);
  });
});
