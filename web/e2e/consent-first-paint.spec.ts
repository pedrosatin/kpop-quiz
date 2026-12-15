import type { Page } from "@playwright/test";
import { CONSENT_BANNER_HEIGHT_VAR, CONSENT_STORAGE_KEY } from "../src/components/Consent/ConsentBanner";
import { listArchiveDates } from "../src/data/archive-dates";
import { expect, test } from "./fixtures/consent-build";
import { ISLAND_SCRIPT } from "./helpers/layout-shift";
import { LOCAL_BUILD_TAG } from "./target";

const archiveDay = listArchiveDates("nameGuess")[0]!;
const dayAfterArchive = new Date(`${archiveDay}T18:00:00.000Z`);
dayAfterArchive.setUTCDate(dayAfterArchive.getUTCDate() + 1);

const viewports = [
  { width: 390, height: 844 },
  { width: 1024, height: 768 },
  { width: 1440, height: 900 },
] as const;

const visits = [
  { id: "first visit", stored: null },
  { id: "returning visit", stored: "rejected" },
] as const;

async function holdIslands(page: Page) {
  await page.route(ISLAND_SCRIPT, () => {});
}

async function staticState(page: Page) {
  return page.evaluate(([name, islandSource]) => {
    const island = new RegExp(islandSource);
    const banner = document.querySelector<HTMLElement>(".consent-banner");
    return {
      bannerHeight: banner?.getBoundingClientRect().height ?? 0,
      published: document.documentElement.style.getPropertyValue(name),
      islandsLoaded: performance.getEntriesByType("resource").filter((entry) => island.test(entry.name)).length,
    };
  }, [CONSENT_BANNER_HEIGHT_VAR, ISLAND_SCRIPT.source] as const);
}

for (const visit of visits) {
  for (const viewport of viewports) {
    test(`consent ${visit.id} ${viewport.width}x${viewport.height}: the static page carries the banner state before hydration`, { tag: LOCAL_BUILD_TAG }, async ({ page, consentURL }) => {
      if (visit.stored) {
        await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CONSENT_STORAGE_KEY, visit.stored] as const);
      }
      await page.setViewportSize(viewport);
      await holdIslands(page);
      await page.goto(`${consentURL}/pt-br/adivinhe/`, { waitUntil: "domcontentloaded" });

      const state = await staticState(page);
      expect(state.islandsLoaded, "no island script may have loaded").toBe(0);
      if (visit.stored) {
        expect(state.bannerHeight).toBe(0);
        expect(state.published).toBe("");
      } else {
        expect(state.bannerHeight).toBeGreaterThan(0);
        expect(state.published).toMatch(/^\d+px$/);
        expect(Math.abs(parseFloat(state.published) - state.bannerHeight)).toBeLessThanOrEqual(1);
      }
    });

    test(`consent ${visit.id} ${viewport.width}x${viewport.height}: Adivinhe keeps the board height reserved before hydration`, { tag: LOCAL_BUILD_TAG }, async ({ page, consentURL }) => {
      if (visit.stored) {
        await page.addInitScript(([key, value]) => localStorage.setItem(key, value), [CONSENT_STORAGE_KEY, visit.stored] as const);
      }
      await page.setViewportSize(viewport);
      await page.clock.setFixedTime(dayAfterArchive);
      const url = `${consentURL}/pt-br/adivinhe/arquivo/${archiveDay}/`;
      const game = page.locator("#name-guess");

      await holdIslands(page);
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await expect(game).toHaveAttribute("aria-busy", "true");
      const reserved = await game.evaluate((element) => element.getBoundingClientRect().height);

      await page.unrouteAll({ behavior: "ignoreErrors" });
      await page.goto(url);
      await expect(page.getByTestId("game-board")).toBeVisible();
      await expect(page.locator(".consent-banner")).toHaveCount(visit.stored ? 0 : 1);
      const board = await game.evaluate((element) => element.getBoundingClientRect().height);
      expect(Math.abs(board - reserved)).toBeLessThanOrEqual(1);
    });
  }
}
