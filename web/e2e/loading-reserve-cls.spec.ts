import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { CONSENT_STORAGE_KEY } from "../src/components/Consent/ConsentBanner";
import { expect, test } from "./fixtures/consent-build";
import { FIXED_REFERENCE_DATE, serveFixedQuiz } from "./helpers/fixed-daily";
import { holdIslandsAndData, observeLayoutShift, readLayoutShift, resetLayoutShift, settleFrames } from "./helpers/layout-shift";
import { LOCAL_BUILD_TAG } from "./target";

const PUBLISHED_DAY = (JSON.parse(readFileSync(new URL("../public/data/daily-set.json", import.meta.url), "utf8")) as { reference_date: string }).reference_date;

const GAMES = [
  { id: "quiz", path: "/pt-br/", final: "[data-testid=game-start]:not([disabled])" },
  { id: "grid", path: "/pt-br/grid/", final: "[data-testid=game-board]" },
  { id: "connections", path: "/pt-br/conexoes/", final: "[data-testid=game-board]" },
  { id: "nameGuess", path: "/pt-br/adivinhe/", final: "[data-testid=game-board]" },
  { id: "wordSearch", path: "/pt-br/caca-palavras/", final: "[data-testid=game-board]" },
  { id: "map", path: "/pt-br/mapa/", final: "[data-testid=game-board]" },
  { id: "timeline", path: "/pt-br/linha-do-tempo/", final: "[data-testid=game-board]" },
  { id: "strands", path: "/pt-br/palavras-conectadas/", final: "[data-testid=game-board]" },
  { id: "crossword", path: "/pt-br/cruzadinha/", final: "[data-testid=game-board]" },
  { id: "code", path: "/pt-br/codigo/", final: "[data-testid=game-board]" },
] as const;

test.use({ launchOptions: { args: ["--font-render-hinting=none"] } });

for (const width of [320, 350, 360, 361, 375]) {
  test(`the Map title keeps its height when Bricolage loads at ${width}px`, { tag: LOCAL_BUILD_TAG }, async ({ browser, consentURL }) => {
    const context = await browser.newContext({ viewport: { width, height: 740 }, isMobile: true, serviceWorkers: "block" });
    await context.route("**/*", (route) => new URL(route.request().url()).origin === consentURL
      ? route.continue()
      : route.abort());
    const page = await context.newPage();
    let release!: () => void;
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route("**/BricolageGrotesque-latin-wght.woff2", async (route) => {
      await held;
      await route.fallback();
    });
    try {
      await page.goto(`${consentURL}/pt-br/mapa/`, { waitUntil: "domcontentloaded" });
      await expect(page.locator(".consent-banner")).toBeVisible();
      const title = page.getByRole("heading", { level: 1 });
      const fallback = (await title.boundingBox())!.height;
      release();
      await settleFrames(page);
      expect(await page.evaluate(() => Array.from(document.fonts).some((font) =>
        font.family.replaceAll('"', "") === "Bricolage Grotesque" && font.status === "loaded",
      ))).toBe(true);
      expect((await title.boundingBox())!.height).toBe(fallback);
    } finally {
      release();
      await context.close();
    }
  });
}

function below(page: Page, selector = "[data-testid=game-about], .hub-games") {
  return page.evaluate((sel) => {
    const element = document.querySelector(sel)!;
    return element.getBoundingClientRect().top + scrollY;
  }, selector);
}

async function coldLoad(page: Page, url: string, final: string, belowSelector?: string) {
  await page.clock.setFixedTime(new Date(`${PUBLISHED_DAY}T18:00:00.000Z`));
  await observeLayoutShift(page);
  const release = await holdIslandsAndData(page);
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await settleFrames(page);
  await resetLayoutShift(page);
  const reserved = await below(page, belowSelector);
  release();
  await expect(page.locator(final).first()).toBeVisible();
  await settleFrames(page);
  return { reserved, final: await below(page, belowSelector), cls: await readLayoutShift(page) };
}

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  for (const game of GAMES) {
    test(`${game.id} ${viewport.width}px, first visit with the consent banner: the reserve holds the board`, { tag: LOCAL_BUILD_TAG }, async ({ page, consentURL }) => {
      await page.setViewportSize(viewport);
      const result = await coldLoad(page, `${consentURL}${game.path}`, game.final);
      expect(result.cls).toBeLessThan(0.02);
    });
  }

  test(`group word-search /pt-br/stray-kids/ ${viewport.width}px: the reserve holds the embedded board`, { tag: LOCAL_BUILD_TAG }, async ({ page, consentURL }) => {
    await page.setViewportSize(viewport);
    const result = await coldLoad(
      page,
      `${consentURL}/pt-br/stray-kids/`,
      "#group-word-search [data-testid=game-board]",
      "#group-about-heading",
    );
    expect(result.cls).toBeLessThan(0.02);
  });
}

for (const viewport of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  for (const game of GAMES.filter((item) => ["connections", "map", "strands"].includes(item.id))) {
    test(`${game.id} ${viewport.width}px: the reserve takes the consent banner off like the board does`, { tag: LOCAL_BUILD_TAG }, async ({ page, consentURL }) => {
      await page.setViewportSize(viewport);
      const open = await coldLoad(page, `${consentURL}${game.path}`, game.final);
      await expect(page.locator(".consent-banner")).toBeVisible();
      expect(open.cls).toBeLessThan(0.02);
      if (viewport.width === 390) expect(Math.abs(open.final - open.reserved), "what follows the game stays put").toBeLessThanOrEqual(2);
    });
  }
}

for (const viewport of [{ width: 360, height: 740 }, { width: 390, height: 844 }]) {
  for (const path of ["/pt-br/", "/en/"]) {
    test(`hub ${path} ${viewport.width}px with today's Quiz done: the games list does not move while the day loads`, { tag: LOCAL_BUILD_TAG }, async ({ page, consentURL }) => {
      await page.setViewportSize(viewport);
      await page.addInitScript(([key, record]) => {
        localStorage.setItem(key, "rejected");
        localStorage.setItem(record, "1");
      }, [CONSENT_STORAGE_KEY, `kpop-match-recorded-quiz-daily-${FIXED_REFERENCE_DATE}`] as const);
      await serveFixedQuiz(page, { guardClock: false });
      await observeLayoutShift(page);
      const release = await holdIslandsAndData(page);
      await page.goto(`${consentURL}${path}`, { waitUntil: "domcontentloaded" });
      await expect(page.locator("html")).toHaveAttribute("data-daily-done", "quiz");
      await settleFrames(page);
      const reserved = await below(page);

      release();
      await expect(page.getByTestId("quiz-see-result")).toBeEnabled();
      await settleFrames(page);
      expect(Math.abs((await below(page)) - reserved), "the games list stays put").toBeLessThanOrEqual(1);
      expect(await readLayoutShift(page)).toBeLessThan(0.02);
    });
  }
}

test("hub requests each data file once per load", { tag: LOCAL_BUILD_TAG }, async ({ page, consentURL }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript((key) => localStorage.setItem(key, "rejected"), CONSENT_STORAGE_KEY);
  const requests = new Map<string, number>();
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    if (pathname.includes("/data/")) requests.set(pathname, (requests.get(pathname) ?? 0) + 1);
  });
  await page.goto(`${consentURL}/pt-br/`, { waitUntil: "networkidle" });
  await expect(page.getByTestId("game-start")).toBeEnabled();
  expect([...requests.keys()].some((path) => path.endsWith("/daily-set.json"))).toBe(true);
  expect(Object.fromEntries([...requests].filter(([, count]) => count > 1))).toEqual({});
});
