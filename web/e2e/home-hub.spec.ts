import { test as base } from "@playwright/test";
import { joinBaseUrl } from "../src/lib/join-base-url";
import { test, expect } from "./fixtures/consent";

const LOCALES = [
  { path: "/pt-br/", title: "Quiz e jogos de K-pop", play: "Jogar", panel: "Jogos de hoje", nav: "Jogos de K-pop", grid: "/pt-br/grid/" },
  { path: "/en/", title: "K-pop quiz and games", play: "Play", panel: "Today's games", nav: "K-pop games", grid: "/en/grid/" },
] as const;

for (const locale of LOCALES) {
  base(`${locale.path} at 390x844 shows the ten games on the first screen, above the consent banner`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(joinBaseUrl(baseURL!, locale.path));
    await expect(page.getByRole("heading", { level: 1, name: locale.title })).toBeVisible();
    const banner = page.locator(".consent-banner");
    const limit = (await banner.count()) && (await banner.isVisible()) ? (await banner.boundingBox())!.y : 844;
    await expect(page.getByTestId("game-start")).toBeEnabled({ timeout: 30_000 });
    const tiles = page.locator(".hub-games-list .game-link");
    await expect(tiles).toHaveCount(9);
    for (const tile of [page.getByTestId("game-start"), ...(await tiles.all())]) {
      const box = (await tile.boundingBox())!;
      expect(box.y + box.height, `${await tile.textContent()} ends above ${limit}`).toBeLessThanOrEqual(limit + 1);
    }
  });

  test(`${locale.path}: the daily quiz starts in one tap and the hub steps aside until the result`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(joinBaseUrl(baseURL!, `${locale.path}?s=quiz`));
    const hub = page.getByTestId("home-hub");
    await expect(hub).toHaveAttribute("data-stage", "hub");
    const play = page.getByRole("button", { name: locale.play, exact: true });
    await expect(play).toBeEnabled({ timeout: 30_000 });
    await play.click();
    await expect(hub).toHaveAttribute("data-stage", "play");
    await expect(page.locator(".hub-games")).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name: locale.title })).toBeAttached();
    await expect(page.getByTestId("game-board")).toBeInViewport();
    expect(new URL(page.url()).searchParams.get("s")).toBe("quiz");
  });

  test(`${locale.path}: the games button opens the list as a dialog and gives focus back`, async ({ page, baseURL }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(joinBaseUrl(baseURL!, locale.path));
    const button = page.getByTestId("games-menu-button");
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await button.click();
    const panel = page.getByRole("dialog", { name: locale.panel });
    await expect(panel).toBeVisible();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    const links = panel.getByRole("navigation", { name: locale.nav }).getByRole("link");
    await expect(links).toHaveCount(10);
    await expect(panel.locator('[aria-current="page"]')).toHaveAttribute("href", new RegExp(`${locale.path}$`));
    await expect.poll(async () => {
      const box = await panel.boundingBox();
      return box && Math.round(box.y + box.height);
    }, { message: "the sheet settles on the bottom edge" }).toBe(844);
    await page.keyboard.press("Shift+Tab");
    await expect(links.last()).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(panel.getByRole("button")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();
  });
}

test("1440: the header fits in one row with no horizontal scroll, and the list opens as a popover under it", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(joinBaseUrl(baseURL!, "/pt-br/conexoes/"));
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  const header = (await page.locator(".site-header").boundingBox())!;
  expect(header.height).toBeLessThanOrEqual(56);
  await page.getByTestId("games-menu-button").click();
  const panel = page.getByRole("dialog", { name: "Jogos de hoje" });
  await expect(panel.getByRole("link", { name: /^Palavras conectadas,/ })).toBeInViewport({ ratio: 1 });
  const box = (await panel.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(header.y + header.height);
  expect(box.width).toBeLessThan(500);
  await page.mouse.click(200, 600);
  await expect(panel).toBeHidden();
});

test("without JavaScript the games button leads to the home list, and every game is a plain link", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto(joinBaseUrl(baseURL!, "/pt-br/mapa/"));
  const button = page.getByTestId("games-menu-button");
  await expect(button).toHaveAttribute("href", /\/pt-br\/#games$/);
  await button.click();
  await expect(page).toHaveURL(/\/pt-br\/#games$/);
  await expect(page.locator(".hub-games-list a")).toHaveCount(9);
  await expect(page.getByTestId("hub-game-strands")).toBeVisible();
  await context.close();
});
