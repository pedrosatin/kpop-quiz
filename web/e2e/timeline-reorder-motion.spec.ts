import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures/consent";
import { expectBoardDirectReady } from "./helpers/boot";
import { fixedTimeline, serveFixedTimeline } from "./helpers/fixed-daily";
import { cardIds } from "./helpers/timeline-board";
import type { TimelinePuzzle } from "../src/lib/timeline-types";

const base = process.env.ASTRO_BASE?.replace(/\/$/, "") ?? "";
const PATHS = { pt: "/pt-br/linha-do-tempo/", en: "/en/timeline/" } as const;
const SLIDE_MS = 200;
const EASE_IN_OUT = "cubic-bezier(0.77, 0, 0.175, 1)";
const EASE_OUT = "cubic-bezier(0.23, 1, 0.32, 1)";
const EPSILON_PX = 1;

const WORST_RELEASES = [
  ['Blackpink Arena Tour 2018 "Special Final In Kyocera Dome Osaka"', "Blackpink"],
  ["Skeleton (Donghae & Eunhyuk song)", "Super Junior Donghae & Eunhyuk"],
  ["Mamihlapinatapai", "Illit"],
  ["KPop Demon Hunters (Brazilian Portuguese soundtrack version)", "HUNTR/X"],
  ["Imperfect-I'mperfect", "Fifty Fifty"],
] as const;

interface Slide {
  id: string;
  duration: number;
  easing: string;
}

interface MoveRecord {
  detail: number;
  framed: boolean;
  before: Record<string, number>;
  start: Record<string, number>;
  slides: Slide[];
  finishedMs: number | null;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

type MoveWindow = Window & { __moves: MoveRecord[] };

function worstCase(): TimelinePuzzle {
  return {
    ...fixedTimeline,
    events: fixedTimeline.events.map((event, index) => {
      const [release, artist] = WORST_RELEASES[index]!;
      return {
        ...event,
        entity_name: artist,
        title: { "pt-BR": `Lançamento de “${release}” (${artist})`, en: `Release of “${release}” (${artist})` },
        description: {
          "pt-BR": `Lançamento do álbum “${release}”, de ${artist}.`,
          en: `Release of the album “${release}” by ${artist}.`,
        },
      };
    }),
  };
}

function cardKey(id: string): string {
  return `timeline-card-${id}`;
}

function center(box: Box): { x: number; y: number } {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function clickCenter(page: Page, box: Box): Promise<void> {
  const { x, y } = center(box);
  await page.mouse.click(x, y);
}

function recordMoves(page: Page): Promise<void> {
  return page.evaluate(() => {
    const win = window as unknown as MoveWindow;
    win.__moves = [];
    const cards = () => Array.from(document.querySelectorAll<HTMLElement>(".timeline-card"));
    const isSlide = (animation: Animation) =>
      (animation.effect as KeyframeEffect).getKeyframes().some((frame) => frame.transform !== undefined);
    const record = (event: MouseEvent) => {
      if (event.type === "pointerup" && !document.querySelector(".timeline-board-wrapper.is-dragging")) return;
      const movedAt = Number(document.timeline.currentTime);
      const move: MoveRecord = {
        detail: event.detail,
        framed: false,
        before: Object.fromEntries(cards().map((card) => [card.dataset.testid!, card.getBoundingClientRect().top])),
        start: {},
        slides: [],
        finishedMs: null,
      };
      win.__moves.push(move);
      requestAnimationFrame(() => {
        const running: Promise<Animation>[] = [];
        for (const card of cards()) {
          for (const animation of card.getAnimations().filter(isSlide)) {
            const id = card.dataset.testid!;
            const now = animation.currentTime;
            animation.currentTime = 0;
            move.start[id] = card.getBoundingClientRect().top;
            animation.currentTime = now;
            const timing = (animation.effect as KeyframeEffect).getTiming();
            move.slides.push({ id, duration: Number(timing.duration), easing: String(timing.easing) });
            running.push(animation.finished);
          }
        }
        move.framed = true;
        Promise.all(running).then(
          () => {
            move.finishedMs = Number(document.timeline.currentTime) - movedAt;
          },
        ).catch(() => undefined);
      });
    };
    addEventListener("click", record, { capture: true });
    addEventListener("pointerup", record, { capture: true });
  });
}

async function recordedMoves(page: Page, count: number): Promise<MoveRecord[]> {
  await expect
    .poll(() => page.evaluate(() => (window as unknown as MoveWindow).__moves.filter((move) => move.framed).length))
    .toBe(count);
  return page.evaluate(() => (window as unknown as MoveWindow).__moves);
}

function slidingCards(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      Array.from(document.querySelectorAll(".timeline-card")).filter((card) =>
        card.getAnimations().some((animation) =>
          (animation.effect as KeyframeEffect).getKeyframes().some((frame) => frame.transform !== undefined),
        ),
      ).length,
  );
}

function rectOf(page: Page, selector: string): Promise<{ top: number; bottom: number }> {
  return page.evaluate((selector) => {
    const { top, bottom } = document.querySelector(selector)!.getBoundingClientRect();
    return { top, bottom };
  }, selector);
}

async function buttonBox(page: Page, id: string, direction: "up" | "down"): Promise<Box> {
  const box = await page.locator(`#timeline-move-${direction}-${id}`).boundingBox();
  expect(box, `the ${direction} button of ${id} has a box`).not.toBeNull();
  return box!;
}

async function openBoard(page: Page, { puzzle, path = PATHS.pt }: { puzzle?: TimelinePuzzle; path?: string } = {}): Promise<string[]> {
  await serveFixedTimeline(page, puzzle ? { puzzle } : {});
  await page.goto(`${base}${path}`);
  await expectBoardDirectReady(page);
  await recordMoves(page);
  const opening = await cardIds(page);
  expect(opening).toHaveLength(5);
  return opening;
}

function expectStartsWhereItWas(move: MoveRecord, ids: readonly string[]): void {
  for (const id of ids) {
    expect(move.start[cardKey(id)], `${id} slides`).toBeDefined();
    expect(Math.abs(move.start[cardKey(id)]! - move.before[cardKey(id)]!), `${id} starts where it was on screen`).toBeLessThanOrEqual(EPSILON_PX);
  }
}

test.describe("move buttons", () => {
  test("timeline slides the two swapped cards for 200 ms after a mouse click on ↓", async ({ page }) => {
    const [first, second, ...rest] = await openBoard(page);

    await page.locator(`#timeline-move-down-${first}`).click();

    await expect.poll(() => cardIds(page)).toEqual([second, first, ...rest]);
    const [click] = await recordedMoves(page, 1);
    expect(click!.detail).toBeGreaterThan(0);
    expect(click!.slides.map((slide) => slide.id).toSorted()).toEqual([cardKey(first!), cardKey(second!)].toSorted());
    for (const slide of click!.slides) {
      expect(slide.duration).toBe(SLIDE_MS);
      expect(slide.easing).toBe(EASE_IN_OUT);
    }
    expectStartsWhereItWas(click!, [first!, second!]);
    await expect.poll(() => slidingCards(page)).toBe(0);
    await expect.poll(async () => (await recordedMoves(page, 1))[0]!.finishedMs).not.toBeNull();
    const finishedMs = (await recordedMoves(page, 1))[0]!.finishedMs!;
    expect(finishedMs).toBeGreaterThanOrEqual(SLIDE_MS - EPSILON_PX);
    expect(finishedMs).toBeLessThan(SLIDE_MS * 5);
    await expect(page.locator(`#timeline-move-down-${first}`)).toBeFocused();
  });

  test("timeline swaps the cards at once when Enter presses ↓", async ({ page }) => {
    const [first, second, ...rest] = await openBoard(page);

    await page.locator(`#timeline-move-down-${first}`).focus();
    await page.keyboard.press("Enter");

    await expect.poll(() => cardIds(page)).toEqual([second, first, ...rest]);
    const [click] = await recordedMoves(page, 1);
    expect(click!.detail).toBe(0);
    expect(click!.slides).toEqual([]);
    expect(await slidingCards(page)).toBe(0);
    await expect(page.locator(`#timeline-move-down-${first}`)).toBeFocused();
  });

  test("timeline swaps the cards at once for a mouse click under reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const [first, second, ...rest] = await openBoard(page);

    await page.locator(`#timeline-move-down-${first}`).click();

    await expect.poll(() => cardIds(page)).toEqual([second, first, ...rest]);
    const [click] = await recordedMoves(page, 1);
    expect(click!.detail).toBeGreaterThan(0);
    expect(click!.slides).toEqual([]);
    await expect(page.locator(`#timeline-move-down-${first}`)).toBeFocused();
  });

  test("timeline restarts a slide from where the card is when ↓ is clicked again mid-slide", async ({ page }) => {
    const opening = await openBoard(page);
    const id = opening[1]!;
    const scrollBefore = await page.evaluate(() => scrollY);

    await clickCenter(page, await buttonBox(page, id, "down"));
    const paused = await page.evaluate((half) => {
      const slides = document.getAnimations().filter((animation) =>
        (animation.effect as KeyframeEffect).getKeyframes().some((frame) => frame.transform !== undefined),
      );
      for (const animation of slides) {
        animation.pause();
        animation.currentTime = half;
      }
      return slides.length;
    }, SLIDE_MS / 2);
    expect(paused, "both cards are mid-slide").toBe(2);
    await clickCenter(page, await buttonBox(page, id, "down"));

    await expect.poll(() => cardIds(page)).toEqual([opening[0], opening[2], opening[3], id, opening[4]]);
    const [, second] = await recordedMoves(page, 2);
    expect(second!.slides.filter((slide) => slide.id === cardKey(id)), "one slide per card").toHaveLength(1);
    expectStartsWhereItWas(second!, [id]);
    await expect.poll(() => slidingCards(page)).toBe(0);
    expect(await page.evaluate(() => scrollY), "the page did not scroll").toBe(scrollBefore);
  });
});

test.describe("mouse drag", () => {
  test("timeline shifts neighbors during a mouse drag and settles the released card into its slot", async ({ page }) => {
    const [first, second, third, ...rest] = await openBoard(page);
    await page.locator(".timeline-card").first().evaluate((card) => card.scrollIntoView({ block: "start" }));
    const titleCenter = async (id: string) => {
      const box = await page.locator(`[data-testid="${cardKey(id)}"] .timeline-card-title`).boundingBox();
      expect(box, `the title of ${id} has a box`).not.toBeNull();
      return center(box!);
    };
    const start = await titleCenter(first!);
    const end = await titleCenter(third!);

    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 8, start.y + 8, { steps: 4 });
    await page.mouse.move(end.x, end.y, { steps: 20 });

    const duringDrag = await page.evaluate(
      ([dragId, secondId, thirdId]) => {
        const dragEl = document.querySelector(`[data-testid="${dragId}"]`)!;
        const sEl = document.querySelector(`[data-testid="${secondId}"]`)!;
        const tEl = document.querySelector(`[data-testid="${thirdId}"]`)!;
        return {
          dragTransform: getComputedStyle(dragEl).transform,
          secondTransform: getComputedStyle(sEl).transform,
          thirdTransform: getComputedStyle(tEl).transform,
        };
      },
      [cardKey(first!), cardKey(second!), cardKey(third!)] as const,
    );
    expect(duringDrag.dragTransform).not.toBe("none");
    expect(duringDrag.secondTransform).not.toBe("none");
    expect(duringDrag.thirdTransform).not.toBe("none");

    await page.mouse.move(end.x, end.y + 18);
    await page.mouse.up();

    await expect.poll(() => cardIds(page)).toEqual([second, third, first, ...rest]);
    const [release] = await recordedMoves(page, 1);
    const settled = release!.slides.find((slide) => slide.id === cardKey(first!));
    expect(settled, "released card settles with animation").toBeDefined();
    expect(settled!.duration).toBe(SLIDE_MS);
    expect(settled!.easing).toBe(EASE_OUT);
    expectStartsWhereItWas(release!, [first!]);
    await expect.poll(() => slidingCards(page)).toBe(0);
  });
});

test.describe("next to the action bar on a phone", () => {
  test.use({ viewport: { width: 390, height: 700 }, isMobile: true, hasTouch: true });

  test("timeline slides a card tapped to the end from where it was while the page reveals it above the bar", async ({ page }) => {
    const opening = await openBoard(page);
    const id = opening[3]!;
    const last = opening[4]!;
    const opened = await buttonBox(page, id, "down");
    const barHeight = await page.evaluate(() => document.querySelector(".timeline-controls")!.getBoundingClientRect().height);
    await page.setViewportSize({ width: 390, height: Math.round(opened.y + opened.height / 2 + barHeight) });
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    const bar = await rectOf(page, ".timeline-controls");
    const button = await buttonBox(page, id, "down");
    expect(button.y, "the ↓ button starts above the bar").toBeLessThan(bar.top - 10);
    expect(button.y + button.height, "the bar covers the rest of the ↓ button").toBeGreaterThan(bar.top + 10);
    expect((await rectOf(page, `[data-testid="${cardKey(last)}"]`)).bottom, "the end of the board sits under the bar").toBeGreaterThan(bar.top);
    const scrollBefore = await page.evaluate(() => scrollY);

    await page.touchscreen.tap(center(button).x, (button.y + bar.top) / 2);

    await expect.poll(() => cardIds(page)).toEqual([...opening.slice(0, 3), last, id]);
    const [click] = await recordedMoves(page, 1);
    expectStartsWhereItWas(click!, [id, last]);
    await expect.poll(() => slidingCards(page)).toBe(0);
    await expect(page.locator(`#timeline-move-up-${id}`)).toBeFocused();
    expect(await page.evaluate(() => scrollY), "the page scrolled to reveal the card").toBeGreaterThan(scrollBefore);
    const card = await rectOf(page, `[data-testid="${cardKey(id)}"]`);
    const barAfter = await rectOf(page, ".timeline-controls");
    expect(card.bottom, "the card sits above the bar").toBeLessThanOrEqual(barAfter.top + EPSILON_PX);
    expect(card.bottom, "the page scrolled no further than the card").toBeGreaterThanOrEqual(barAfter.top - 2 * EPSILON_PX);
  });
});

test.describe("worst-case titles at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });

  for (const [locale, path] of Object.entries(PATHS)) {
    test(`timeline keeps long real titles inside their cards (${locale})`, async ({ page }) => {
      await openBoard(page, { puzzle: worstCase(), path });

      const layout = await page.evaluate(() => {
        const doc = document.scrollingElement!;
        return {
          overflow: doc.scrollWidth - doc.clientWidth,
          cards: Array.from(document.querySelectorAll(".timeline-card")).map((card) => {
            const title = card.querySelector(".timeline-card-title")!;
            const box = card.getBoundingClientRect();
            const text = title.getBoundingClientRect();
            const actions = card.querySelector(".timeline-card-actions")!.getBoundingClientRect();
            const overlaps = text.left < actions.right && actions.left < text.right && text.top < actions.bottom && actions.top < text.bottom;
            return { titleOverflow: title.scrollWidth - title.clientWidth, inside: text.left >= box.left && text.right <= box.right, overlaps };
          }),
        };
      });
      expect(layout.overflow, "no horizontal scroll").toBe(0);
      for (const [index, card] of layout.cards.entries()) {
        expect(card.titleOverflow, `card ${index + 1} wraps its title`).toBeLessThanOrEqual(0);
        expect(card.inside, `card ${index + 1} keeps its title inside`).toBe(true);
        expect(card.overlaps, `card ${index + 1} keeps its title off the buttons`).toBe(false);
      }
    });
  }

  test("timeline slides worst-case cards of different heights each by its own distance", async ({ page }) => {
    const [first, second, ...rest] = await openBoard(page, { puzzle: worstCase() });
    const heights = await page.locator(".timeline-card").evaluateAll((cards) => cards.slice(0, 2).map((card) => card.getBoundingClientRect().height));
    expect(heights[0], "the first two cards differ in height").not.toBe(heights[1]);

    const button = await buttonBox(page, first!, "down");
    await page.touchscreen.tap(center(button).x, center(button).y);

    await expect.poll(() => cardIds(page)).toEqual([second, first, ...rest]);
    const [click] = await recordedMoves(page, 1);
    expectStartsWhereItWas(click!, [first!, second!]);
    await expect.poll(() => slidingCards(page)).toBe(0);
  });
});
