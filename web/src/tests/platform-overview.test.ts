// @vitest-environment node
import { readFileSync } from "node:fs";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import PlatformOverview from "../components/PlatformOverview.astro";
import { ARCHIVE_GAMES, ARCHIVE_PATHS } from "../lib/daily-archive";
import { SEO_ROUTES, seoGameName } from "../lib/seo-routes";
import { getMessages } from "../i18n/catalog";

describe("homepage game discovery", () => {
  it.each(["pt-BR", "en"] as const)("renders ten crawlable game links in %s", async (locale) => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(PlatformOverview, { props: { locale } });
    const doc = new JSDOM(html).window.document;
    const base = import.meta.env.BASE_URL.replace(/\/$/, "");
    const links = [...doc.querySelectorAll("h3 a")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      SEO_ROUTES.filter((route) => route.locale === locale).map((route) => `${base}${route.path}`),
    );
    expect(links.every((link) => Boolean(link.textContent?.trim()))).toBe(true);
    expect(doc.body.textContent).toContain("BLACKPINK");
    expect(doc.body.textContent).toContain("DEADLINE");
    expect(doc.body.textContent).not.toContain("Mapa de origens");
  });

  it.each(["pt-BR", "en"] as const)("lists eight static archive index links in %s", async (locale) => {
    const messages = getMessages(locale);
    const container = await AstroContainer.create();
    const html = await container.renderToString(PlatformOverview, { props: { locale } });
    const doc = new JSDOM(html).window.document;
    const base = import.meta.env.BASE_URL.replace(/\/$/, "");
    const links = [...doc.querySelectorAll(".platform-archive-list a")];
    expect(links.map((link) => link.getAttribute("href"))).toEqual(
      ARCHIVE_GAMES.map((game) => `${base}${ARCHIVE_PATHS[game][locale]}`),
    );
    expect(links.map((link) => link.textContent?.trim())).toEqual(
      ARCHIVE_GAMES.map((game) => seoGameName(game, messages)),
    );
    expect(html).not.toMatch(/Wordle/i);
    expect(html).not.toContain("/stray-kids/");
  });

  it.each(["pt-br", "en"])("keeps %s discovery below the quiz", (locale) => {
    const page = readFileSync(new URL(`../pages/${locale}/index.astro`, import.meta.url), "utf-8");
    expect(page.indexOf("<PlatformOverview ")).toBeGreaterThan(page.indexOf("client:load"));
  });

  it.each(["pt-BR", "en"] as const)("tells how the quiz works inside the editorial section in %s", async (locale) => {
    const messages = getMessages(locale);
    const container = await AstroContainer.create();
    const html = await container.renderToString(PlatformOverview, { props: { locale } });
    const doc = new JSDOM(html).window.document;
    const steps = [...doc.querySelectorAll(".platform-quiz-steps li")].map((li) => li.textContent);
    expect(steps).toEqual([...messages.quizHowToPlay]);
    expect(doc.body.textContent).toContain(messages.intro);
    expect(doc.querySelectorAll("h3 a")).toHaveLength(10);
  });

  it.each(["pt-br", "en"])("leaves no quiz-only block between the %s hub and the editorial section", (locale) => {
    const page = readFileSync(new URL(`../pages/${locale}/index.astro`, import.meta.url), "utf-8");
    expect(page).not.toMatch(/home-about|how-to-play|<h2\b/);
  });
});
