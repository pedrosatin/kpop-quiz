import type { CDPSession, Page } from "@playwright/test";
import { expect, test } from "./fixtures/consent";
import { expectBoardDirectReady } from "./helpers/boot";
import { serveFixedTimeline } from "./helpers/fixed-daily";
import { settleEffects } from "./helpers/passive-effects";
import { cardIds, savedOrder } from "./helpers/timeline-board";

const base = process.env.ASTRO_BASE?.replace(/\/$/, "") ?? "";
const SLIDE_MS = 200;
const EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";

const locales = [
  { id: "pt", path: "/pt-br/linha-do-tempo/", announced: /movido para a posição 3 de 5/ },
  { id: "en", path: "/en/timeline/", announced: /moved to position 3 of 5/ },
] as const;

interface Point {
  x: number;
  y: number;
}

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function openPhoneBoard(page: Page, path = "/pt-br/linha-do-tempo/"): Promise<string[]> {
  await serveFixedTimeline(page);
  await page.goto(`${base}${path}`);
  await expectBoardDirectReady(page);
  const opening = await cardIds(page);
  expect(opening).toHaveLength(5);
  return opening;
}

async function handleCenter(page: Page, index: number): Promise<Point> {
  const box = await page.locator(".timeline-card").nth(index).locator(".timeline-drag-handle").boundingBox();
  expect(box, `card ${index} handle has a box`).not.toBeNull();
  return { x: Math.round(box!.x + box!.width / 2), y: Math.round(box!.y + box!.height / 2) };
}

async function sendTouchMoveSteps(
  cdp: CDPSession,
  from: Point,
  to: Point,
  stepPx = 6,
  delayMs = 8,
  id = 1,
): Promise<void> {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const steps = Math.max(1, Math.round(Math.hypot(dx, dy) / stepPx));
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x: Math.round(from.x + dx * t), y: Math.round(from.y + dy * t), id }],
    });
    if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
  }
}

type RecordedSlide = { card: string; id: string; duration: number; easing: string };

async function recordSlides(page: Page): Promise<void> {
  await page.evaluate(() => {
    const win = window as unknown as { __slides: RecordedSlide[] };
    win.__slides = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const animation = animate.call(this, keyframes, options);
      const timing = (animation.effect as KeyframeEffect).getTiming();
      win.__slides.push({
        card: this.getAttribute("data-testid") ?? "",
        id: animation.id,
        duration: Number(timing.duration),
        easing: String(timing.easing),
      });
      return animation;
    };
  });
}

async function recordedSlides(page: Page, id: string, cards: string[]): Promise<RecordedSlide[]> {
  return page.evaluate(
    ([slideId, testIds]) =>
      (window as unknown as { __slides: RecordedSlide[] }).__slides.filter(
        (slide) => slide.id === slideId && (testIds as string[]).includes(slide.card),
      ),
    [id, cards.map((card) => `timeline-card-${card}`)] as const,
  );
}

async function activeTransformAnimations(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      Array.from(document.querySelectorAll(".timeline-card")).filter((card) =>
        card.getAnimations().some((animation) =>
          (animation.effect as KeyframeEffect).getKeyframes().some((frame) => frame.transform !== undefined),
        ),
      ).length,
  );
}

for (const locale of locales) {
  test(`touch drag by the handle reorders the first card after the third and announces the new position (${locale.id})`, async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== "chromium", "CDP raw touch dispatch runs on Chromium");
    const [first, second, third, ...rest] = await openPhoneBoard(page, locale.path);
    const start = await handleCenter(page, 0);
    const thirdBox = (await page.locator(".timeline-card").nth(2).boundingBox())!;
    const end = { x: start.x, y: Math.round(thirdBox.y + thirdBox.height * 0.72) };

    const cdp = await page.context().newCDPSession(page);
    try {
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...start, id: 1 }] });
      await sendTouchMoveSteps(cdp, start, end, 4, 8);
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    } finally {
      await cdp.detach();
    }

    const expected = [second, third, first, ...rest];
    await expect.poll(() => cardIds(page)).toEqual(expected);
    await expect.poll(() => activeTransformAnimations(page)).toBe(0);
    await expect(page.locator('.timeline-live-region[role="status"]')).toHaveText(locale.announced);
    await settleEffects(page);
    expect(await savedOrder(page)).toEqual(expected);
  });
}

test("touch scrolling outside the handle scrolls the page without dragging any card", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "CDP raw touch dispatch runs on Chromium");
  const opening = await openPhoneBoard(page);
  const scrollBefore = await page.evaluate(() => window.scrollY);
  const titleBox = (await page.locator(".timeline-card").nth(2).locator(".timeline-card-title").boundingBox())!;
  const start = { x: Math.round(titleBox.x + titleBox.width / 2), y: Math.round(titleBox.y + titleBox.height / 2) };
  const end = { x: start.x, y: Math.max(80, start.y - 180) };

  const cdp = await page.context().newCDPSession(page);
  let draggedDuringSwipe = false;
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...start, id: 1 }] });
    await sendTouchMoveSteps(cdp, start, end, 6, 8);
    draggedDuringSwipe = await page.evaluate(() =>
      document.querySelector(".timeline-board-wrapper")!.classList.contains("is-dragging"),
    );
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }

  expect(draggedDuringSwipe).toBe(false);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(scrollBefore);
  expect(await cardIds(page)).toEqual(opening);
  await settleEffects(page);
  expect(await savedOrder(page)).toBeNull();
});

test("touch drag transforms the card directly, animates neighbors with WAAPI, avoids list re-renders, and settles on release", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "CDP raw touch dispatch runs on Chromium");
  const [first, second, third, ...rest] = await openPhoneBoard(page);
  await page.evaluate(() => {
    const win = window as unknown as { __listMutations: number };
    win.__listMutations = 0;
    const list = document.querySelector(".timeline-board-list")!;
    new MutationObserver((records) => {
      for (const r of records) if (r.type === "childList") win.__listMutations += 1;
    }).observe(list, { childList: true });
  });
  await recordSlides(page);

  const start = await handleCenter(page, 0);
  const thirdBox = (await page.locator(".timeline-card").nth(2).boundingBox())!;
  const end = { x: start.x, y: Math.round(thirdBox.y + thirdBox.height * 0.72) };

  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...start, id: 1 }] });
    await sendTouchMoveSteps(cdp, start, end, 8, 4);

    const mid = await page.evaluate((dragId) => {
      const dragEl = document.querySelector(`[data-testid="timeline-card-${dragId}"]`)!;
      return {
        dragTransform: getComputedStyle(dragEl).transform,
        mutationsDuringDrag: (window as unknown as { __listMutations: number }).__listMutations,
      };
    }, first!);

    expect(mid.dragTransform).not.toBe("none");
    await expect.poll(async () => (await recordedSlides(page, "timeline-card-slide", [second!, third!])).length).toBeGreaterThan(0);
    for (const slide of await recordedSlides(page, "timeline-card-slide", [second!, third!])) {
      expect(slide.duration).toBe(SLIDE_MS);
      expect(slide.easing).toBe(EASE_IN_OUT);
    }
    expect(mid.mutationsDuringDrag).toBe(0);

    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }

  await expect.poll(async () => (await recordedSlides(page, "timeline-card-settle", [first!])).length).toBe(1);
  const [settle] = await recordedSlides(page, "timeline-card-settle", [first!]);
  expect(settle!.duration).toBe(SLIDE_MS);
  expect(settle!.easing).toBe(EASE_OUT);

  await expect.poll(() => cardIds(page)).toEqual([second, third, first, ...rest]);
  await expect.poll(() => activeTransformAnimations(page)).toBe(0);
});

test("touching the card again mid-settle grabs it from its visible position without jumping", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "CDP raw touch dispatch runs on Chromium");
  const [first, second, third, ...rest] = await openPhoneBoard(page);
  const start = await handleCenter(page, 0);
  const thirdBox = (await page.locator(".timeline-card").nth(2).boundingBox())!;
  const releasePoint = { x: start.x, y: Math.round(thirdBox.y + thirdBox.height * 0.88) };

  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...start, id: 1 }] });
    await sendTouchMoveSteps(cdp, start, releasePoint, 8, 4);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    const paused = await page.evaluate((dragId) => {
      const el = document.querySelector(`[data-testid="timeline-card-${dragId}"]`)!;
      const settle = el.getAnimations().find((a) => a.id === "timeline-card-settle");
      if (!settle) return null;
      settle.pause();
      settle.currentTime = 40;
      const rect = el.getBoundingClientRect();
      const handle = el.querySelector(".timeline-drag-handle")!.getBoundingClientRect();
      return {
        top: rect.top,
        hx: Math.round(handle.left + handle.width / 2),
        hy: Math.round(handle.top + handle.height / 2),
      };
    }, first!);
    expect(paused, "settle animation is running and catchable").not.toBeNull();

    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x: paused!.hx, y: paused!.hy, id: 2 }],
    });
    const topRightAfterGrab = await page.evaluate(
      (dragId) => document.querySelector(`[data-testid="timeline-card-${dragId}"]`)!.getBoundingClientRect().top,
      first!,
    );
    expect(Math.abs(topRightAfterGrab - paused!.top)).toBeLessThanOrEqual(2);

    const firstBox = (await page.locator(".timeline-card").nth(0).boundingBox())!;
    await sendTouchMoveSteps(
      cdp,
      { x: paused!.hx, y: paused!.hy },
      { x: paused!.hx, y: Math.round(firstBox.y + firstBox.height / 2) },
      8,
      4,
      2,
    );
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }

  await expect.poll(() => cardIds(page)).toEqual([first, second, third, ...rest]);
  await expect.poll(() => activeTransformAnimations(page)).toBe(0);
});

test("reduced motion keeps direct 1:1 tracking while neighbors and release settle without animation", async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "CDP raw touch dispatch runs on Chromium");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const [first, second, third, ...rest] = await openPhoneBoard(page);
  const start = await handleCenter(page, 0);
  const thirdBox = (await page.locator(".timeline-card").nth(2).boundingBox())!;
  const end = { x: start.x, y: Math.round(thirdBox.y + thirdBox.height * 0.72) };

  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...start, id: 1 }] });
    await sendTouchMoveSteps(cdp, start, end, 8, 4);

    const mid = await page.evaluate(
      ([dragId, secondId, thirdId]) => {
        const dragEl = document.querySelector(`[data-testid="timeline-card-${dragId}"]`)!;
        const sEl = document.querySelector(`[data-testid="timeline-card-${secondId}"]`)!;
        const tEl = document.querySelector(`[data-testid="timeline-card-${thirdId}"]`)!;
        return {
          dragTransform: getComputedStyle(dragEl).transform,
          neighborAnims: sEl.getAnimations().length + tEl.getAnimations().length,
          secondTransform: getComputedStyle(sEl).transform,
        };
      },
      [first!, second!, third!] as const,
    );
    expect(mid.dragTransform).not.toBe("none");
    expect(mid.secondTransform).not.toBe("none");
    expect(mid.neighborAnims).toBe(0);

    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  } finally {
    await cdp.detach();
  }

  const releaseAnims = await activeTransformAnimations(page);
  expect(releaseAnims).toBe(0);
  await expect.poll(() => cardIds(page)).toEqual([second, third, first, ...rest]);
});

test("touchCancel returns the card to its original slot without reordering", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "CDP raw touch dispatch runs on Chromium");
  const opening = await openPhoneBoard(page);
  const start = await handleCenter(page, 0);
  const thirdBox = (await page.locator(".timeline-card").nth(2).boundingBox())!;
  const end = { x: start.x, y: Math.round(thirdBox.y + thirdBox.height * 0.72) };

  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...start, id: 1 }] });
    await sendTouchMoveSteps(cdp, start, end, 8, 4);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  } finally {
    await cdp.detach();
  }

  await expect.poll(() => activeTransformAnimations(page)).toBe(0);
  expect(await cardIds(page)).toEqual(opening);
  await settleEffects(page);
  expect(await savedOrder(page)).toBeNull();
});
