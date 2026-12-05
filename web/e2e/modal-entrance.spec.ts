import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures/consent";
import { ConnectionsPage } from "./pages/connections.page";
import { serveFixedGrid } from "./helpers/fixed-daily";
import { joinBaseUrl } from "../src/lib/join-base-url";

type FirstFrame = {
  cardOpacity: number;
  cardTransform: string;
  backdropOpacity: number;
  backdropTransform: string;
  transitions: { property: string; duration: number }[];
};

async function watchFirstFrame(page: Page, card: string): Promise<void> {
  await page.evaluate((selector) => {
    const state = window as unknown as { __firstFrame: unknown };
    state.__firstFrame = null;
    const observer = new MutationObserver(() => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) return;
      observer.disconnect();
      const backdrop = element.parentElement!;
      const cardStyle = getComputedStyle(element);
      const backdropStyle = getComputedStyle(backdrop);
      state.__firstFrame = {
        cardOpacity: Number(cardStyle.opacity),
        cardTransform: cardStyle.transform,
        backdropOpacity: Number(backdropStyle.opacity),
        backdropTransform: backdropStyle.transform,
        transitions: [...element.getAnimations(), ...backdrop.getAnimations()].map((animation) => ({
          property: (animation as CSSTransition).transitionProperty,
          duration: Number((animation.effect as KeyframeEffect).getTiming().duration),
        })),
      };
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }, card);
}

function firstFrame(page: Page): Promise<FirstFrame> {
  return page.evaluate(() => (window as unknown as { __firstFrame: FirstFrame }).__firstFrame);
}

async function expectAtRest(card: Locator): Promise<void> {
  await expect.poll(() => card.evaluate((el) => getComputedStyle(el).transform)).toBe("none");
  await expect.poll(() => card.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await expect.poll(() => card.evaluate((el) => getComputedStyle(el.parentElement!).opacity)).toBe("1");
}

type PanelFrame = FirstFrame & {
  cardOrigin: string;
  panelLeft: number;
  panelWidth: number;
  triggerCenter: number;
};

async function watchPanelOpen(page: Page): Promise<void> {
  await page.evaluate(() => {
    const state = window as unknown as { __firstFrame: unknown };
    state.__firstFrame = null;
    const panel = document.querySelector<HTMLElement>(".games-panel")!;
    const backdrop = panel.parentElement!;
    const trigger = document.querySelector<HTMLElement>('[data-testid="games-menu-button"]')!;
    const observer = new MutationObserver(() => {
      if (backdrop.hidden) return;
      observer.disconnect();
      const cardStyle = getComputedStyle(panel);
      const backdropStyle = getComputedStyle(backdrop);
      const triggerBox = trigger.getBoundingClientRect();
      state.__firstFrame = {
        cardOpacity: Number(cardStyle.opacity),
        cardTransform: cardStyle.transform,
        cardOrigin: cardStyle.transformOrigin,
        panelLeft: panel.offsetLeft,
        panelWidth: panel.offsetWidth,
        triggerCenter: triggerBox.left + triggerBox.width / 2,
        backdropOpacity: Number(backdropStyle.opacity),
        backdropTransform: backdropStyle.transform,
        transitions: [...panel.getAnimations(), ...backdrop.getAnimations()].map((animation) => ({
          property: (animation as CSSTransition).transitionProperty,
          duration: Number((animation.effect as KeyframeEffect).getTiming().duration),
        })),
      };
    });
    observer.observe(backdrop, { attributes: true, attributeFilter: ["hidden"] });
  });
}

async function openGamesPanel(page: Page, baseURL: string, viewport: { width: number; height: number }): Promise<PanelFrame> {
  await page.setViewportSize(viewport);
  await page.goto(joinBaseUrl(baseURL, "/pt-br/"));
  const button = page.getByTestId("games-menu-button");
  await expect(button).toHaveAttribute("aria-expanded", "false");
  await watchPanelOpen(page);
  await button.click();
  await expect(page.getByTestId("games-panel")).toBeVisible();
  return (await firstFrame(page)) as PanelFrame;
}

async function waitForStatsTrigger(page: Page): Promise<Locator> {
  const island = page.locator('astro-island[component-url*="StatsNavTrigger"]');
  await expect(island).toBeAttached();
  await expect(island).not.toHaveAttribute("ssr");
  return page.locator("#stats-open-nav-btn");
}

test.describe("modal entrance", () => {
  test("give-up and stats cards scale in from 0.96 with the backdrop fading, keep focus, and close at once", async ({ page, baseURL }) => {
    const connections = new ConnectionsPage(page, baseURL!);
    await connections.open();

    await watchFirstFrame(page, ".confirm-dialog-card");
    await page.getByTestId("game-board").getByRole("button", { name: "Desistir" }).click();
    const confirm = page.locator(".confirm-dialog-card");
    await expect(confirm).toBeVisible();
    const giveUpFrame = await firstFrame(page);
    expect(giveUpFrame.cardOpacity).toBeLessThan(1);
    expect(giveUpFrame.cardTransform).toBe("matrix(0.96, 0, 0, 0.96, 0, 0)");
    expect(giveUpFrame.backdropOpacity).toBeLessThan(1);
    expect(giveUpFrame.backdropTransform).toBe("none");
    expect(giveUpFrame.transitions).toEqual(expect.arrayContaining([
      { property: "opacity", duration: 200 },
      { property: "transform", duration: 200 },
    ]));
    await expect(confirm.getByRole("button", { name: "Cancelar" })).toBeFocused();
    await expectAtRest(confirm);
    await page.keyboard.press("Escape");
    expect(await page.locator(".modal-backdrop").count()).toBe(0);

    const trigger = await waitForStatsTrigger(page);
    await watchFirstFrame(page, ".stats-modal-card");
    await trigger.click();
    const stats = page.locator(".stats-modal-card");
    await expect(stats).toBeVisible();
    const statsFrame = await firstFrame(page);
    expect(statsFrame.cardOpacity).toBeLessThan(1);
    expect(statsFrame.cardTransform).toBe("matrix(0.96, 0, 0, 0.96, 0, 0)");
    expect(statsFrame.backdropOpacity).toBeLessThan(1);
    await expect(stats.locator(".modal-close")).toBeFocused();
    await expectAtRest(stats);
    await stats.locator(".modal-close").click();
    expect(await page.locator(".modal-backdrop").count()).toBe(0);
    await expect(trigger).toBeFocused();
  });

  test("reduced motion only fades the cards, in 150ms", async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const connections = new ConnectionsPage(page, baseURL!);
    await connections.open();

    for (const [card, open] of [
      [".confirm-dialog-card", () => page.getByTestId("game-board").getByRole("button", { name: "Desistir" }).click()],
      [".stats-modal-card", async () => (await waitForStatsTrigger(page)).click()],
    ] as const) {
      await watchFirstFrame(page, card);
      await open();
      await expect(page.locator(card)).toBeVisible();
      const frame = await firstFrame(page);
      expect(frame.cardOpacity).toBeLessThan(1);
      expect(frame.cardTransform).toBe("none");
      expect(frame.transitions).toEqual([
        { property: "opacity", duration: 150 },
        { property: "opacity", duration: 150 },
      ]);
      await expectAtRest(page.locator(card));
      await page.keyboard.press("Escape");
      await expect(page.locator(".modal-backdrop")).toHaveCount(0);
    }
  });

  test("the games panel rises as a sheet from the bottom edge on the phone and closes at once", async ({ page, baseURL }) => {
    const frame = await openGamesPanel(page, baseURL!, { width: 390, height: 844 });
    expect(frame.cardOpacity).toBeLessThan(1);
    expect(frame.cardTransform).toBe("matrix(1, 0, 0, 1, 0, 16)");
    expect(frame.backdropOpacity).toBeLessThan(1);
    expect(frame.backdropTransform).toBe("none");
    expect(frame.transitions).toEqual(expect.arrayContaining([
      { property: "opacity", duration: 200 },
      { property: "transform", duration: 200 },
    ]));
    const panel = page.getByTestId("games-panel");
    await expectAtRest(panel);
    const rest = (await panel.boundingBox())!;
    expect(rest.y + rest.height).toBeCloseTo(844, 0);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  });

  test("the games panel grows from the Jogos button on the desktop and closes at once", async ({ page, baseURL }) => {
    const frame = await openGamesPanel(page, baseURL!, { width: 1440, height: 900 });
    expect(frame.cardOpacity).toBeLessThan(1);
    expect(frame.cardTransform).toBe("matrix(0.96, 0, 0, 0.96, 0, 0)");
    expect(frame.backdropTransform).toBe("none");
    expect(frame.transitions).toEqual(expect.arrayContaining([
      { property: "opacity", duration: 200 },
      { property: "transform", duration: 200 },
    ]));
    const [x, y] = frame.cardOrigin.split(" ").map(parseFloat);
    expect(y).toBe(0);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(frame.panelWidth);
    expect(Math.abs(x! - (frame.triggerCenter - frame.panelLeft))).toBeLessThanOrEqual(1);
    const panel = page.getByTestId("games-panel");
    await expectAtRest(panel);
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
  });

  test("with reduced motion the games panel only fades, at both widths", async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      const frame = await openGamesPanel(page, baseURL!, viewport);
      expect(frame.cardOpacity).toBeLessThan(1);
      expect(frame.cardTransform).toBe("none");
      expect(frame.transitions).toEqual([
        { property: "opacity", duration: 150 },
        { property: "opacity", duration: 150 },
      ]);
      await expectAtRest(page.getByTestId("games-panel"));
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("games-panel")).toBeHidden();
    }
  });

  test("the Grade search picker opens without animation", async ({ page, baseURL }) => {
    await serveFixedGrid(page, { guardClock: false });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(joinBaseUrl(baseURL!, "/pt-br/grid/"));
    await expect(page.getByTestId("game-board")).toBeVisible();

    await watchFirstFrame(page, ".grid-picker");
    await page.getByTestId("game-board").locator('.grid-cell-btn[data-row="0"][data-col="0"]').click();
    await expect(page.getByRole("listbox")).toBeVisible();
    const frame = await firstFrame(page);
    expect(frame).toMatchObject({ cardOpacity: 1, cardTransform: "none", backdropOpacity: 1, transitions: [] });
    await expect(page.getByRole("combobox")).toBeFocused();
  });
});
