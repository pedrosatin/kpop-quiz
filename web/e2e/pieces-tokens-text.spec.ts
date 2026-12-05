import type { Page } from "@playwright/test";
import { joinBaseUrl } from "../src/lib/join-base-url";
import { expect, test } from "./fixtures/consent";
import { routeCrosswordDaily } from "./helpers/crossword-daily";
import { MapPage } from "./pages/map.page";
import { TimelinePage } from "./pages/timeline.page";

async function actionColor(page: Page): Promise<string> {
  return page.evaluate(() => {
    const probe = document.createElement("button");
    probe.className = "btn btn-primary";
    document.body.append(probe);
    const color = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return color;
  });
}

async function controlsInside(page: Page, selector: string) {
  return page.locator(selector).evaluateAll((elements) => {
    const width = document.documentElement.clientWidth;
    return elements
      .filter((el) => el.checkVisibility())
      .map((el) => {
        const box = el.getBoundingClientRect();
        return { name: el.textContent?.trim() || el.getAttribute("aria-label"), left: box.left, right: box.right, clipped: el.scrollWidth > el.clientWidth + 1 };
      })
      .filter((box) => box.left < -1 || box.right > width + 1 || box.clipped);
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`a pressed button fills with the action color in the ${theme} theme`, async ({ page, baseURL }) => {
    await page.emulateMedia({ colorScheme: theme });
    await routeCrosswordDaily(page);
    await page.goto(joinBaseUrl(baseURL!, "/pt-br/cruzadinha/"));
    const clue = page.locator(".crossword-clues .btn").nth(1);
    await clue.click();
    await page.mouse.move(0, 0);
    await expect(clue).toHaveAttribute("aria-pressed", "true");

    const action = await actionColor(page);
    await expect(clue).toHaveCSS("background-color", action);
    await expect(clue).toHaveCSS("border-top-color", action);
  });
}

test("the timeline arrows show the same focus ring as every other control", async ({ page, baseURL }) => {
  const timeline = new TimelinePage(page, baseURL!);
  await timeline.open();
  const down = page.locator(".timeline-card").first().locator(".timeline-btn-down");
  await down.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(down).toBeFocused();

  const ring = await down.evaluate((el) => {
    const style = getComputedStyle(el);
    return { outline: `${style.outlineStyle} ${style.outlineColor}`, offset: style.outlineOffset, shadow: style.boxShadow };
  });
  const global = await page.evaluate(() => {
    const probe = document.createElement("button");
    document.body.append(probe);
    probe.focus();
    const style = getComputedStyle(probe);
    const ring = { outline: `${style.outlineStyle} ${style.outlineColor}`, offset: style.outlineOffset };
    probe.remove();
    return ring;
  });
  expect(ring).toEqual({ ...global, shadow: "none" });
});

test.describe("text at 200% (390px phone zoomed to 195 CSS px)", () => {
  test.use({ viewport: { width: 195, height: 422 } });

  test("the header takes two rows and the timeline keeps its controls whole", async ({ page, baseURL }) => {
    const timeline = new TimelinePage(page, baseURL!);
    await timeline.open();

    const header = await page.locator(".site-header").boundingBox();
    expect(header!.height).toBeLessThanOrEqual(2 * 44 + 16);
    expect(await controlsInside(page, ".site-header a, .site-header button")).toEqual([]);

    const check = page.getByRole("button", { name: "Verificar ordem" });
    await expect(check).toBeVisible();
    expect(await controlsInside(page, ".game-actions .btn")).toEqual([]);

    const card = await page.locator(".timeline-card").first().boundingBox();
    const arrows = await page.locator(".timeline-card").first().locator(".timeline-btn").evaluateAll((buttons) =>
      buttons.map((button) => button.getBoundingClientRect().right));
    for (const right of arrows) expect(right).toBeLessThanOrEqual(card!.x + card!.width);
  });
});

test("the map result fits a 320px phone with text at 200%", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  const map = new MapPage(page, baseURL!);
  await map.open();
  await page.addStyleTag({ content: "html { font-size: 200% }" });
  await page.getByRole("button", { name: "Desistir" }).click();
  await page.getByRole("button", { name: "Sim, desistir" }).click();
  await map.expectResult();

  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(await controlsInside(page, ".end-actions .btn, .end-actions a")).toEqual([]);
});

for (const width of [360, 390]) {
  for (const path of ["/pt-br/mapa/", "/pt-br/codigo/", "/en/map/"]) {
    test(`${path} at ${width}px: "K-pop" never ends a line at the hyphen`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(joinBaseUrl(baseURL!, path));
      await expect(page.locator("h1")).toBeVisible();
      const broken = await page.evaluate(() => {
        const found: string[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node as Text;
          for (const match of text.data.matchAll(/K-pop/g)) {
            if (!text.parentElement?.checkVisibility()) continue;
            const range = document.createRange();
            range.setStart(text, match.index);
            range.setEnd(text, match.index + match[0].length);
            const lines = new Set([...range.getClientRects()].map((rect) => Math.round(rect.top)));
            if (lines.size > 1) found.push(text.parentElement!.textContent!.trim().slice(0, 60));
          }
        }
        return found;
      });
      expect(broken).toEqual([]);
    });
  }
}
