import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  GAME_ACTIONS_HEIGHT_VAR,
  coveredAtBottom,
  findStickyBar,
  growthScroll,
  installStickyBarSpace,
} from "./sticky-bar-space";

type Box = { top: number; height: number };

/** jsdom has no layout: each element answers the box the test gives it. */
const boxes = new Map<Element, Box>();

function rectOf(el: Element): DOMRect {
  const box = boxes.get(el) ?? { top: 0, height: 0 };
  return { top: box.top, bottom: box.top + box.height, height: box.height, left: 0, right: 100, width: 100, x: 0, y: box.top, toJSON() {} };
}

/** jsdom has no ResizeObserver: this one lets a test report a resize. */
const resizeCallbacks = new Set<() => void>();
class FakeResizeObserver {
  private readonly callback: () => void;
  constructor(callback: () => void) {
    this.callback = callback;
  }
  observe() {
    resizeCallbacks.add(this.callback);
  }
  unobserve() {}
  disconnect() {
    resizeCallbacks.delete(this.callback);
  }
}
const reportResize = () => resizeCallbacks.forEach((callback) => callback());

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
const flushMutations = () => new Promise<void>((resolve) => setTimeout(resolve));

beforeEach(() => {
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return rectOf(this);
  });
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (this: Element) {
    return (boxes.has(this) ? [rectOf(this)] : []) as unknown as DOMRectList;
  });
  Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resizeCallbacks.clear();
  boxes.clear();
  document.body.innerHTML = "";
  document.documentElement.removeAttribute("style");
});

/** A game page: a board with a cell, then the sticky bar with a button. */
function mountGame({ sticky = true } = {}) {
  document.body.innerHTML = `
    <main>
      <div class="board"><button class="cell">A</button></div>
      <div class="game-actions" style="position: ${sticky ? "sticky" : "static"}">
        <p class="game-actions-message">Hint</p>
        <button class="action">Check</button>
      </div>
    </main>`;
  const bar = document.querySelector<HTMLElement>(".game-actions")!;
  const cell = document.querySelector<HTMLElement>(".cell")!;
  const action = document.querySelector<HTMLElement>(".action")!;
  boxes.set(bar, { top: 650, height: 150 });
  boxes.set(cell, { top: 600, height: 44 });
  boxes.set(action, { top: 700, height: 44 });
  return { bar, cell, action };
}

describe("growthScroll", () => {
  it("returns what a grown, stuck bar took from the content", () => {
    expect(growthScroll({ top: 650, height: 150 }, { top: 600, height: 200 })).toBe(50);
  });

  it("ignores a bar that grew downward from its place in the page", () => {
    expect(growthScroll({ top: 400, height: 150 }, { top: 400, height: 200 })).toBe(0);
  });

  it("ignores a bar that shrank or kept its height", () => {
    expect(growthScroll({ top: 600, height: 200 }, { top: 650, height: 150 })).toBe(0);
    expect(growthScroll({ top: 650, height: 150 }, { top: 500, height: 150 })).toBe(0);
  });
});

describe("coveredAtBottom", () => {
  it("is true for an element that reaches past the visible edge", () => {
    expect(coveredAtBottom({ top: 620, bottom: 664, height: 44 }, 650)).toBe(true);
  });

  it("is false for an element above the edge", () => {
    expect(coveredAtBottom({ top: 600, bottom: 650, height: 50 }, 650)).toBe(false);
  });

  it("leaves alone an element taller than the room above the edge", () => {
    expect(coveredAtBottom({ top: 0, bottom: 900, height: 900 }, 650)).toBe(false);
  });
});

describe("findStickyBar", () => {
  it("finds the rendered sticky bar", () => {
    const { bar } = mountGame();
    expect(findStickyBar(document)).toBe(bar);
  });

  it("skips a bar that is not sticky", () => {
    mountGame({ sticky: false });
    expect(findStickyBar(document)).toBeNull();
  });
});

describe("installStickyBarSpace", () => {
  it("publishes the sticky bar's height and removes it on stop", () => {
    mountGame();
    const stop = installStickyBarSpace(document);
    expect(document.documentElement.style.getPropertyValue(GAME_ACTIONS_HEIGHT_VAR)).toBe("150px");
    stop();
    expect(document.documentElement.style.getPropertyValue(GAME_ACTIONS_HEIGHT_VAR)).toBe("");
  });

  it("publishes nothing while the bar is not sticky", () => {
    mountGame({ sticky: false });
    const stop = installStickyBarSpace(document);
    expect(document.documentElement.style.getPropertyValue(GAME_ACTIONS_HEIGHT_VAR)).toBe("");
    stop();
  });

  it("scrolls by what the stuck bar took when a message grows it", async () => {
    const { bar } = mountGame();
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const stop = installStickyBarSpace(document);
    boxes.set(bar, { top: 600, height: 200 });
    reportResize();
    expect(scrollBy).toHaveBeenCalledWith(0, 50);
    expect(document.documentElement.style.getPropertyValue(GAME_ACTIONS_HEIGHT_VAR)).toBe("200px");
    stop();
  });

  it("rechecks the bar when its state class changes", async () => {
    const { bar } = mountGame();
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const stop = installStickyBarSpace(document);
    boxes.set(bar, { top: 600, height: 200 });
    bar.classList.add("is-incorrect");
    await flushMutations();
    expect(scrollBy).toHaveBeenCalledWith(0, 50);
    stop();
  });

  it("stops publishing when a panel inside the bar turns it static", async () => {
    const { bar } = mountGame();
    const stop = installStickyBarSpace(document);
    const source = document.createElement("div");
    source.hidden = true;
    bar.append(source);
    await flushMutations();
    bar.style.position = "static";
    source.hidden = false;
    await flushMutations();
    expect(document.documentElement.style.getPropertyValue(GAME_ACTIONS_HEIGHT_VAR)).toBe("");
    stop();
  });

  it("ignores class changes on the board, such as each move of a drag", async () => {
    const { bar, cell } = mountGame();
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const stop = installStickyBarSpace(document);
    boxes.set(bar, { top: 600, height: 200 });
    cell.classList.add("is-selecting");
    cell.append(document.createElement("span"));
    await flushMutations();
    expect(scrollBy).not.toHaveBeenCalled();
    expect(document.documentElement.style.getPropertyValue(GAME_ACTIONS_HEIGHT_VAR)).toBe("150px");
    stop();
  });

  it("tracks a bar that mounts after it starts", async () => {
    document.body.innerHTML = "<main><p>Loading</p></main>";
    const stop = installStickyBarSpace(document);
    expect(document.documentElement.style.getPropertyValue(GAME_ACTIONS_HEIGHT_VAR)).toBe("");
    const bar = document.createElement("div");
    bar.className = "game-actions";
    bar.style.position = "sticky";
    boxes.set(bar, { top: 680, height: 120 });
    document.querySelector("main")!.append(bar);
    await flushMutations();
    expect(document.documentElement.style.getPropertyValue(GAME_ACTIONS_HEIGHT_VAR)).toBe("120px");
    stop();
  });

  it("does not scroll when the window resize grew the bar", () => {
    const { bar } = mountGame();
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const stop = installStickyBarSpace(document);
    boxes.set(bar, { top: 600, height: 200 });
    window.dispatchEvent(new Event("resize"));
    expect(scrollBy).not.toHaveBeenCalled();
    expect(document.documentElement.style.getPropertyValue(GAME_ACTIONS_HEIGHT_VAR)).toBe("200px");
    stop();
  });

  it("does not scroll when a different bar replaces the old one", async () => {
    mountGame();
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    const stop = installStickyBarSpace(document);
    const { bar } = mountGame();
    boxes.set(bar, { top: 500, height: 300 });
    await flushMutations();
    expect(scrollBy).not.toHaveBeenCalled();
    expect(document.documentElement.style.getPropertyValue(GAME_ACTIONS_HEIGHT_VAR)).toBe("300px");
    stop();
  });

  it("scrolls a focused element that sits behind the bar into view", async () => {
    const { cell } = mountGame();
    boxes.set(cell, { top: 620, height: 44 });
    const scrollIntoView = vi.fn<Element["scrollIntoView"]>();
    cell.scrollIntoView = scrollIntoView;
    const stop = installStickyBarSpace(document);
    cell.focus();
    await nextFrame();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    stop();
  });

  it("measures a focused element carried by a moving ancestor where it comes to rest", async () => {
    const { cell } = mountGame();
    const board = cell.parentElement!;
    boxes.set(cell, { top: 620, height: 44 });
    const scrollIntoView = vi.fn<Element["scrollIntoView"]>();
    cell.scrollIntoView = scrollIntoView;
    let land = () => {};
    const slide = {
      playState: "running",
      effect: { getKeyframes: () => [{ transform: "translateY(-80px)" }, { transform: "none" }] },
      finished: new Promise<void>((resolve) => {
        land = resolve;
      }),
    };
    board.getAnimations = () => [slide as unknown as Animation];
    const stop = installStickyBarSpace(document);
    cell.focus();
    await nextFrame();
    expect(scrollIntoView).not.toHaveBeenCalled();

    board.getAnimations = () => [];
    land();
    await flushMutations();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    stop();
  });

  it("ignores motion that does not move the focused element's box", async () => {
    const { cell } = mountGame();
    boxes.set(cell, { top: 620, height: 44 });
    const scrollIntoView = vi.fn<Element["scrollIntoView"]>();
    cell.scrollIntoView = scrollIntoView;
    const fade = { playState: "running", effect: { getKeyframes: () => [{ borderColor: "red" }] }, finished: new Promise<void>(() => {}) };
    cell.parentElement!.getAnimations = () => [fade as unknown as Animation];
    const stop = installStickyBarSpace(document);
    cell.focus();
    await nextFrame();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    stop();
  });

  it("does not wait for an endless animation on an ancestor, like a spinner", async () => {
    const { cell } = mountGame();
    boxes.set(cell, { top: 620, height: 44 });
    const scrollIntoView = vi.fn<Element["scrollIntoView"]>();
    cell.scrollIntoView = scrollIntoView;
    const spin = {
      playState: "running",
      effect: {
        getKeyframes: () => [{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }],
        getTiming: () => ({ iterations: Infinity }),
      },
      finished: new Promise<void>(() => {}),
    };
    cell.parentElement!.getAnimations = () => [spin as unknown as Animation];
    const stop = installStickyBarSpace(document);
    cell.focus();
    await nextFrame();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    stop();
  });

  it("leaves focus above the bar where it is", async () => {
    const { cell } = mountGame();
    boxes.set(cell, { top: 500, height: 44 });
    const scrollIntoView = vi.fn<Element["scrollIntoView"]>();
    cell.scrollIntoView = scrollIntoView;
    const stop = installStickyBarSpace(document);
    cell.focus();
    await nextFrame();
    expect(scrollIntoView).not.toHaveBeenCalled();
    stop();
  });

  it("never scrolls for focus inside a dialog, which scrolls its own list", async () => {
    mountGame();
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    const option = document.createElement("button");
    dialog.append(option);
    document.querySelector("main")!.append(dialog);
    boxes.set(option, { top: 620, height: 44 });
    const scrollIntoView = vi.fn<Element["scrollIntoView"]>();
    option.scrollIntoView = scrollIntoView;
    const stop = installStickyBarSpace(document);
    option.focus();
    await nextFrame();
    expect(scrollIntoView).not.toHaveBeenCalled();
    stop();
  });

  it("never scrolls for focus inside the bar", async () => {
    const { action } = mountGame();
    const scrollIntoView = vi.fn<Element["scrollIntoView"]>();
    action.scrollIntoView = scrollIntoView;
    const stop = installStickyBarSpace(document);
    action.focus();
    await nextFrame();
    expect(scrollIntoView).not.toHaveBeenCalled();
    stop();
  });

  it("measures the open consent banner as the edge when it sits higher", async () => {
    const { cell } = mountGame();
    boxes.set(cell, { top: 520, height: 44 });
    const banner = document.createElement("div");
    banner.className = "consent-banner";
    document.body.append(banner);
    boxes.set(banner, { top: 540, height: 260 });
    const scrollIntoView = vi.fn<Element["scrollIntoView"]>();
    cell.scrollIntoView = scrollIntoView;
    const stop = installStickyBarSpace(document);
    cell.focus();
    await nextFrame();
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    stop();
  });
});
