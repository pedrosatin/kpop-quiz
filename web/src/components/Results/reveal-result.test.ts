import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { revealResult } from "./reveal-result";

type Box = { top: number; bottom: number };

let calls: Array<{ target: string; options: ScrollIntoViewOptions | undefined }>;
let frames: FrameRequestCallback[];

function flushFrame() {
  const pending = frames;
  frames = [];
  for (const frame of pending) frame(0);
}

function setup(card: Box, share: Box, { reduced = false, height = 800, visual }: { reduced?: boolean; height?: number; visual?: { offsetTop: number; height: number } } = {}) {
  document.body.innerHTML = `<div class="game-actions"><div class="result-card-slot"></div><div class="end-actions"><div class="end-actions-main"></div></div></div>`;
  const slot = document.querySelector<HTMLElement>(".result-card-slot")!;
  const row = document.querySelector<HTMLElement>(".end-actions-main")!;
  const box = ({ top, bottom }: Box) => () => ({ top, bottom, height: bottom - top, left: 0, right: 0, width: 0, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;
  slot.getBoundingClientRect = box(card);
  row.getBoundingClientRect = box(share);
  vi.stubGlobal("innerHeight", height);
  vi.stubGlobal("visualViewport", visual ?? null);
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query === "(prefers-reduced-motion: reduce)" }) as MediaQueryList);
  return slot;
}

beforeEach(() => {
  calls = [];
  frames = [];
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((frame) => frames.push(frame));
  vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
    frames.splice(id - 1, 1);
  });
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
  vi.restoreAllMocks();
});

describe("revealResult", () => {
  it("leaves the page alone when the card and the share row are on screen", () => {
    revealResult(setup({ top: 300, bottom: 600 }, { top: 610, bottom: 660 }));
    flushFrame();
    expect(calls).toEqual([]);
  });

  it("scrolls the share row up to the foot of the screen when the card sits below the fold", () => {
    revealResult(setup({ top: 700, bottom: 1000 }, { top: 1010, bottom: 1060 }));
    flushFrame();
    expect(calls).toEqual([{ target: "end-actions-main", options: { block: "end", behavior: "smooth" } }]);
  });

  it("counts the consent banner as off screen", () => {
    document.documentElement.style.setProperty("--consent-banner-height", "120px");
    revealResult(setup({ top: 300, bottom: 600 }, { top: 610, bottom: 720 }));
    flushFrame();
    expect(calls).toEqual([{ target: "end-actions-main", options: { block: "end", behavior: "smooth" } }]);
  });

  it("puts the top of the card at the top when the card and the row do not fit together", () => {
    revealResult(setup({ top: 500, bottom: 1200 }, { top: 1210, bottom: 1260 }, { height: 700 }));
    flushFrame();
    expect(calls).toEqual([{ target: "result-card-slot", options: { block: "start", behavior: "smooth" } }]);
  });

  it("brings back a card scrolled past the top", () => {
    revealResult(setup({ top: -200, bottom: 100 }, { top: 110, bottom: 160 }));
    flushFrame();
    expect(calls).toEqual([{ target: "result-card-slot", options: { block: "start", behavior: "smooth" } }]);
  });

  it("measures after a frame, not while the result mounts", () => {
    revealResult(setup({ top: 700, bottom: 1000 }, { top: 1010, bottom: 1060 }));
    expect(calls).toEqual([]);
    flushFrame();
    expect(calls).toHaveLength(1);
  });

  it("does not scroll when the result unmounts before the frame", () => {
    const cancel = revealResult(setup({ top: 700, bottom: 1000 }, { top: 1010, bottom: 1060 }));
    cancel();
    flushFrame();
    expect(calls).toEqual([]);
  });

  it("counts the part under the virtual keyboard as off screen", () => {
    revealResult(setup({ top: 300, bottom: 600 }, { top: 610, bottom: 660 }, { visual: { offsetTop: 0, height: 500 } }));
    flushFrame();
    expect(calls).toEqual([{ target: "end-actions-main", options: { block: "end", behavior: "smooth" } }]);
  });

  it("puts the card at the top when it does not fit above the virtual keyboard", () => {
    revealResult(setup({ top: 100, bottom: 400 }, { top: 410, bottom: 460 }, { visual: { offsetTop: 0, height: 300 } }));
    flushFrame();
    expect(calls).toEqual([{ target: "result-card-slot", options: { block: "start", behavior: "smooth" } }]);
  });

  it("jumps without smooth scrolling under reduced motion", () => {
    revealResult(setup({ top: 700, bottom: 1000 }, { top: 1010, bottom: 1060 }, { reduced: true }));
    flushFrame();
    expect(calls).toEqual([{ target: "end-actions-main", options: { block: "end", behavior: "auto" } }]);
  });
});
