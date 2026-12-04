import type { CDPSession, Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures/consent";
import { RESULT_GUARD_MS } from "../src/components/Results/use-result-action-guard";
import { serveFixedCode, serveFixedCrossword } from "./helpers/fixed-daily";
import { crossGuard } from "./helpers/guard-clock";
import { ConnectionsPage } from "./pages/connections.page";
import { GridPage } from "./pages/grid.page";
import { MapPage } from "./pages/map.page";
import { NameGuessPage } from "./pages/name-guess.page";
import { openQuizCustomize, QuizPage } from "./pages/quiz.page";
import { TimelinePage } from "./pages/timeline.page";
import { WordSearchPage } from "./pages/word-search.page";
import { joinBaseUrl } from "../src/lib/join-base-url";

const PRESSED = "matrix(0.97, 0, 0, 0.97, 0, 0)";
const PHONE = { hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } } as const;

type Finger = { cdp: CDPSession; x: number; y: number; swallow: boolean };

const sessions = new WeakMap<Page, CDPSession>();

async function touchSession(page: Page): Promise<CDPSession> {
  const known = sessions.get(page);
  if (known) return known;
  const created = await page.context().newCDPSession(page);
  sessions.set(page, created);
  return created;
}

async function press(page: Page, target: Locator, { swallow = false } = {}): Promise<Finger> {
  await target.evaluate((element) => element.scrollIntoView({ block: "center", inline: "center" }));
  const box = await target.boundingBox();
  expect(box, "pressed element has a box").not.toBeNull();
  const x = Math.round(box!.x + box!.width / 2);
  const y = Math.round(box!.y + box!.height / 2);
  const hit = await target.evaluate((element, point) => element.contains(document.elementFromPoint(point.x, point.y)), { x, y });
  expect(hit, "the finger lands on the element, not on a bar above it").toBe(true);
  if (swallow) {
    await page.evaluate(() => {
      const root = document.documentElement;
      delete root.dataset.swallowed;
      const stop = (event: Event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        root.dataset.swallowed = event.type;
      };
      window.addEventListener("click", stop, true);
      window.addEventListener("contextmenu", stop, true);
      Object.assign(window, { stopPress: stop });
    });
  }
  const cdp = await touchSession(page);
  await cdp.send("Input.emulateTouchFromMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
  return { cdp, x, y, swallow };
}

async function lift(page: Page, finger: Finger): Promise<void> {
  await finger.cdp.send("Input.emulateTouchFromMouseEvent", { type: "mouseReleased", x: finger.x, y: finger.y, button: "left", clickCount: 1 });
  if (!finger.swallow) return;
  await expect(page.locator("html"), "the tap was caught before it reached the page").toHaveAttribute("data-swallowed");
  await page.evaluate(() => {
    const stop = (window as unknown as { stopPress: EventListener }).stopPress;
    window.removeEventListener("click", stop, true);
    window.removeEventListener("contextmenu", stop, true);
    delete document.documentElement.dataset.swallowed;
  });
}

type Look = { transform: string; color: string; background: string; fill: string; stroke: string };

function look(target: Locator): Promise<Look> {
  return target.evaluate((element) => {
    const style = getComputedStyle(element);
    return { transform: style.transform, color: style.color, background: style.backgroundColor, fill: style.fill, stroke: style.stroke };
  });
}

function pressTransition(target: Locator) {
  return target.evaluate((element) => {
    const style = getComputedStyle(element);
    const properties = style.transitionProperty.split(",").map((value) => value.trim());
    const at = properties.indexOf("transform");
    const pick = (list: string) => {
      const values = list.split(/,(?![^(]*\))/).map((value) => value.trim());
      return values[at % values.length] ?? "";
    };
    return at === -1 ? null : { duration: pick(style.transitionDuration), easing: pick(style.transitionTimingFunction) };
  });
}

async function expectPressFeedback(page: Page, target: Locator, kind: "scale" | "color"): Promise<void> {
  await expect(target).toBeVisible();
  const resting = await look(target);
  expect(resting.transform, "resting element is not scaled").toBe("none");
  const finger = await press(page, target, { swallow: true });
  if (kind === "scale") {
    await expect(target, `${target} shrinks under the finger`).toHaveCSS("transform", PRESSED);
  } else {
    await expect.poll(async () => {
      const pressed = await look(target);
      return pressed.transform === "none" && (["color", "background", "fill", "stroke"] as const).some((key) => pressed[key] !== resting[key]);
    }, { message: `a color-only press on ${target} changes a color and keeps the size` }).toBe(true);
  }
  await lift(page, finger);
  await expect(target).toHaveCSS("transform", "none");
}

async function expectNoScaleWhilePressed(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  const finger = await press(page, target);
  await expect.poll(() => page.evaluate(() => document.querySelectorAll(":active").length), { message: "the press reached the page" }).toBeGreaterThan(0);
  const state = await target.evaluate((element) => ({
    transform: getComputedStyle(element).transform,
    scaling: element.getAnimations().some((animation) => animation instanceof CSSTransition && animation.transitionProperty === "transform"),
  }));
  await lift(page, finger);
  expect(state).toEqual({ transform: "none", scaling: false });
}

async function openConnections(page: Page, baseURL: string): Promise<Locator> {
  await new ConnectionsPage(page, baseURL).open();
  return page.getByTestId("game-board");
}

async function openQuizRound(page: Page, baseURL: string): Promise<Locator> {
  const quiz = new QuizPage(page, baseURL);
  await quiz.open();
  await quiz.start();
  return page.getByTestId("game-board");
}

test.describe("press on a phone", () => {
  test.use(PHONE);

  const scaleTargets: { name: string; target: (page: Page, baseURL: string) => Promise<Locator> }[] = [
    { name: "a .btn", target: async (page, baseURL) => (await openConnections(page, baseURL)).getByRole("button", { name: "Embaralhar" }) },
    { name: "a Connections tile", target: async (page, baseURL) => (await openConnections(page, baseURL)).locator(".connections-tile").first() },
    {
      name: "a Grade cell",
      target: async (page, baseURL) => {
        await new GridPage(page, baseURL).open();
        return page.getByTestId("game-board").locator(".grid-cell-btn").first();
      },
    },
    { name: "a Quiz option", target: async (page, baseURL) => (await openQuizRound(page, baseURL)).locator("label.option").first() },
    {
      name: "a Linha do Tempo arrow",
      target: async (page, baseURL) => {
        await new TimelinePage(page, baseURL).open();
        return page.getByTestId("game-board").locator(".timeline-btn-down").first();
      },
    },
  ];

  for (const { name, target: open } of scaleTargets) {
    test(`holding ${name} shrinks it to 0.97 and lifting brings it back`, async ({ page, baseURL }) => {
      const target = await open(page, baseURL!);
      await expect(target).toBeVisible();
      expect(await pressTransition(target)).toEqual({ duration: "0.16s", easing: "cubic-bezier(0.23, 1, 0.32, 1)" });

      const finger = await press(page, target);
      await expect(target).toHaveCSS("transform", PRESSED);
      await lift(page, finger);
      await expect(target).toHaveCSS("transform", "none");
    });
  }

  test("a disabled button and an aria-disabled button keep their size under the finger", async ({ page, baseURL }) => {
    const board = await openConnections(page, baseURL!);
    const submit = board.getByRole("button", { name: "Enviar" });
    await expect(submit).toBeDisabled();
    await expectNoScaleWhilePressed(page, submit);

    await new MapPage(page, baseURL!).open();
    const answer = page.locator(".map-pilot-pick").getByRole("button");
    await expect(answer).toHaveAttribute("aria-disabled", "true");
    await expectNoScaleWhilePressed(page, answer);
  });

  test("a word search cell keeps its size under the finger", async ({ page, baseURL }) => {
    await new WordSearchPage(page, baseURL!).open();
    await expectNoScaleWhilePressed(page, page.locator(".word-search-cell").first());
  });

  test("a crossword cell keeps its size under the finger", async ({ page, baseURL }) => {
    await serveFixedCrossword(page);
    await page.goto(joinBaseUrl(baseURL!, "/pt-br/cruzadinha/"));
    await expectNoScaleWhilePressed(page, page.locator("#crossword input").first());
  });

  test("the page drops the gray tap flash and keeps text at its own size", async ({ page, baseURL }) => {
    await openConnections(page, baseURL!);
    const root = await page.evaluate(() => {
      const style = getComputedStyle(document.documentElement);
      return { flash: style.getPropertyValue("-webkit-tap-highlight-color"), adjust: style.getPropertyValue("-webkit-text-size-adjust") };
    });
    expect(root).toEqual({ flash: "rgba(0, 0, 0, 0)", adjust: "100%" });
    await expect(page.locator(".connections-tile").first()).toHaveCSS("user-select", "none");
    await expect(page.locator("body")).not.toHaveCSS("user-select", "none");
  });

  test("Safari gets a passive touchstart listener on the document, so :active shows on touch", async ({ page, baseURL }) => {
    await openConnections(page, baseURL!);
    const cdp = await page.context().newCDPSession(page);
    const { result } = await cdp.send("Runtime.evaluate", { expression: "document" });
    const { listeners } = await cdp.send("DOMDebugger.getEventListeners", { objectId: result.objectId! });
    expect(listeners.filter((listener) => listener.type === "touchstart").map((listener) => listener.passive)).toEqual([true]);
  });

  test("every control on the game pages answers the press with scale or color", async ({ page, baseURL }) => {
    test.setTimeout(120_000);
    const board = await openConnections(page, baseURL!);
    for (const [target, kind] of [
      [board.locator(".connections-tile").first(), "scale"],
      [board.getByRole("button", { name: "Desistir" }), "scale"],
      [page.locator("#theme-toggle"), "scale"],
      [page.locator(".how-to-play summary"), "scale"],
      [page.locator(".wordmark"), "color"],
      [page.locator(".language-link"), "color"],
      [page.getByTestId("games-menu-button"), "scale"],
      [page.locator("main a:not([class])").first(), "color"],
      [page.locator(".game-about-details summary").first(), "color"],
      [page.locator("footer a").first(), "color"],
    ] as const) {
      await expectPressFeedback(page, target, kind);
    }

    await page.getByRole("button", { name: "Ver estatísticas e sequência" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expectPressFeedback(page, dialog.locator(".stats-tab-btn:not(.is-active)").first(), "color");
    await expectPressFeedback(page, dialog.locator(".modal-close"), "scale");
    await page.keyboard.press("Escape");

    await page.getByTestId("games-menu-button").click();
    const games = page.getByRole("dialog", { name: "Jogos de hoje" });
    await expectPressFeedback(page, games.locator(".game-link:not([aria-current])").first(), "color");
    await page.keyboard.press("Escape");

    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    });
    await page.reload();
    await board.getByRole("button", { name: "Desistir" }).click();
    const confirm = page.getByRole("dialog");
    await expectPressFeedback(page, confirm.getByRole("button", { name: "Sim, desistir" }), "scale");
    await confirm.getByRole("button", { name: "Sim, desistir" }).click();
    const result = page.getByTestId("game-result");
    await expect(result).toBeVisible();
    await expectPressFeedback(page, result.locator(".share-toggle"), "color");
    await expectPressFeedback(page, result.locator(".end-actions-link").first(), "color");
    await expectPressFeedback(page, result.locator(".end-actions-share"), "scale");

    const grid = new GridPage(page, baseURL!);
    await grid.open();
    await page.getByTestId("game-board").locator(".grid-cell-btn").first().click();
    const picker = page.getByRole("dialog");
    await picker.getByRole("combobox").fill("tw");
    await expectPressFeedback(page, picker.getByRole("option").first(), "color");

    const quiz = new QuizPage(page, baseURL!);
    await quiz.open();
    await expectPressFeedback(page, page.getByTestId("quiz-feature-customize"), "scale");
    await openQuizCustomize(page);
    await expectPressFeedback(page, page.locator(".setup-customize-toggle"), "color");
    await expectPressFeedback(page, page.locator(".choice").first(), "scale");
    await expectPressFeedback(page, page.locator(".timer-choice"), "color");

    await new NameGuessPage(page, baseURL!).open();
    await expectPressFeedback(page, page.locator(".keyboard-key").first(), "scale");
  });

  test("map country buttons and map shapes answer the press on a wide touch screen", async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await new MapPage(page, baseURL!).open();
    await expectPressFeedback(page, page.locator(".map-pilot-country:not(:disabled)").first(), "scale");
    await expectPressFeedback(page, page.locator(".map-pilot-feature.is-pickable").first(), "color");
  });
});

test.describe("press with reduced motion", () => {
  test.use({ ...PHONE, reducedMotion: "reduce" });

  test("the press still scales, with no visible transition", async ({ page, baseURL }) => {
    const board = await openConnections(page, baseURL!);
    const tile = board.locator(".connections-tile").first();
    const transition = await pressTransition(tile);
    expect(transition).not.toBeNull();
    expect(Number.parseFloat(transition!.duration) * 1000).toBeLessThan(20);

    const finger = await press(page, tile);
    await expect(tile).toHaveCSS("transform", PRESSED);
    await lift(page, finger);
  });
});

async function expectReadableField(field: Locator): Promise<void> {
  await expect(field).toBeVisible();
  const size = await field.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
  expect(size, "16px or more keeps iOS from zooming on focus").toBeGreaterThanOrEqual(16);
}

test.describe("text fields on a phone", () => {
  test.use(PHONE);

  test("the Grade search opens at 16px with a keyboard set up for names", async ({ page, baseURL }) => {
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    await new GridPage(page, baseURL!).open();
    await page.getByTestId("game-board").locator(".grid-cell-btn").first().click();
    const search = page.getByRole("dialog").getByRole("combobox");
    await expect(search).toBeFocused();
    await expectReadableField(search);
    for (const [name, value] of [["enterkeyhint", "search"], ["autocapitalize", "none"], ["autocorrect", "off"], ["spellcheck", "false"]] as const) {
      await expect(search).toHaveAttribute(name, value);
    }
  });

  test("the crossword, code and map fields are 16px or more", async ({ page, baseURL }) => {
    await serveFixedCrossword(page);
    await page.goto(joinBaseUrl(baseURL!, "/pt-br/cruzadinha/"));
    await expectReadableField(page.locator("#crossword input").first());

    await serveFixedCode(page);
    await page.goto(joinBaseUrl(baseURL!, "/pt-br/codigo/"));
    await expectReadableField(page.locator(".code-slots select").first());

    await new MapPage(page, baseURL!).open();
    await expectReadableField(page.locator(".map-pilot-select"));
  });

  test("the share text shown when sharing fails is 16px or more", async ({ page, baseURL }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    });
    const board = await openConnections(page, baseURL!);
    await board.getByRole("button", { name: "Desistir" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Sim, desistir" }).click();
    await expect(page.getByTestId("game-result")).toBeVisible();
    await crossGuard(page, RESULT_GUARD_MS + 100);
    await page.getByTestId("end-actions-share").click();
    await expectReadableField(page.locator(".end-actions-fallback .share-preview"));
  });
});

test.describe("browser chrome", () => {
  test.use({ ...PHONE, colorScheme: "light" });

  test("the viewport keeps zoom and the bar takes the header color of each theme", async ({ page, baseURL }) => {
    await openConnections(page, baseURL!);
    await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", "width=device-width, initial-scale=1");
    await expect(page.locator('meta[name="theme-color"][media*="light"]')).toHaveAttribute("content", "#FFFFFF");
    await expect(page.locator('meta[name="theme-color"][media*="dark"]')).toHaveAttribute("content", "#241A27");

    const header = page.locator(".site-header");
    const toggle = page.locator("#theme-toggle");
    for (const [theme, color, rgb] of [["light", "#FFFFFF", "rgb(255, 255, 255)"], ["dark", "#241A27", "rgb(36, 26, 39)"]] as const) {
      await toggle.click();
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(header).toHaveCSS("background-color", rgb);
      for (const meta of await page.locator('meta[name="theme-color"]').all()) {
        await expect(meta).toHaveAttribute("content", color);
      }
    }
  });
});

