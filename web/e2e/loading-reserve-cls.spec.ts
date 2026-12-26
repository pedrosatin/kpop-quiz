import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { CONSENT_STORAGE_KEY } from "../src/components/Consent/ConsentBanner";
import { canonicalJson } from "../src/data/daily-artifact";
import type { StrandsPuzzle } from "../src/lib/strands-types";
import { expect, test } from "./fixtures/consent-build";
import { FIXED_REFERENCE_DATE, fixedStrands, serveFixedQuiz, serveFixedStrands } from "./helpers/fixed-daily";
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

async function coldLoad(
  page: Page,
  url: string,
  final: string,
  options: { belowSelector?: string; referenceDate?: string } = {},
) {
  const { belowSelector, referenceDate = PUBLISHED_DAY } = options;
  await page.clock.setFixedTime(new Date(`${referenceDate}T18:00:00.000Z`));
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

function signStrandsPuzzle(puzzle: StrandsPuzzle): StrandsPuzzle {
  const { puzzle_id: _ignored, ...content } = puzzle;
  const puzzle_id = createHash("sha256").update(JSON.stringify(canonicalJson(content))).digest("hex");
  return { ...content, puzzle_id };
}

function strandsWithTheme(
  base: StrandsPuzzle,
  theme: { "pt-BR": string; en: string },
  extraWord = false,
): StrandsPuzzle {
  let words = base.words;
  if (extraWord) {
    const splitTarget = base.words.find((w) => !w.is_spangram && w.cells.length >= 7)!;
    const firstPart = splitTarget.word.slice(0, 3);
    const secondPart = splitTarget.word.slice(3);
    words = [
      ...base.words.filter((w) => w !== splitTarget),
      {
        ...splitTarget,
        ...(splitTarget.id !== undefined ? { id: `${splitTarget.id}1` } : {}),
        word: firstPart,
        labels: { "pt-BR": firstPart, en: firstPart },
        cells: splitTarget.cells.slice(0, 3),
        canonical_name: firstPart,
      },
      {
        ...splitTarget,
        ...(splitTarget.id !== undefined ? { id: `${splitTarget.id}2` } : {}),
        word: secondPart,
        labels: { "pt-BR": secondPart, en: secondPart },
        cells: splitTarget.cells.slice(3),
        canonical_name: secondPart,
      },
    ];
  }
  return signStrandsPuzzle({ ...base, theme, words });
}

const STRANDS_RESERVE_CASES: Array<{ label: string; puzzle: StrandsPuzzle }> = [
  { label: "8 words and long theme", puzzle: fixedStrands },
  {
    label: "8 words and short theme",
    puzzle: strandsWithTheme(fixedStrands, { "pt-BR": "Grupos dos anos 2010", en: "2010s Groups" }),
  },
  {
    label: "9 words and extra-long theme",
    puzzle: strandsWithTheme(
      fixedStrands,
      { "pt-BR": "Integrantes do grupo Tomorrow X Together da Coreia", en: "Members of Tomorrow X Together" },
      true,
    ),
  },
];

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
      { belowSelector: "#group-about-heading" },
    );
    expect(result.cls).toBeLessThan(0.02);
  });
}

for (const viewport of [{ width: 768, height: 1024 }, { width: 1024, height: 768 }, { width: 1280, height: 800 }]) {
  test(`grid ${viewport.width}px, first visit with the consent banner: the skeleton keeps the reserved height`, { tag: LOCAL_BUILD_TAG }, async ({ page, consentURL }) => {
    await page.setViewportSize(viewport);
    const result = await coldLoad(page, `${consentURL}/pt-br/grid/`, "[data-testid=game-board]");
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

  for (const { label, puzzle } of STRANDS_RESERVE_CASES) {
    test(`strands ${viewport.width}px (${label}): the reserve stays put regardless of theme length or word count`, { tag: LOCAL_BUILD_TAG }, async ({ page, consentURL }) => {
      await page.setViewportSize(viewport);
      await serveFixedStrands(page, { puzzle, guardClock: false });
      const open = await coldLoad(
        page,
        `${consentURL}/pt-br/palavras-conectadas/`,
        "[data-testid=game-board]",
        { referenceDate: puzzle.reference_date },
      );
      await expect(page.locator(".consent-banner")).toBeVisible();
      expect(open.cls).toBeLessThan(0.02);
      expect(Math.abs(open.final - open.reserved), "what follows the game stays put").toBeLessThanOrEqual(2);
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
