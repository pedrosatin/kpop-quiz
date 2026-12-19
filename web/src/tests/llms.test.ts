import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getMessages, type Messages, type SeoRouteKey } from "../i18n/catalog";
import { getGroupPageCopy } from "../i18n/group-pages";
import { buildLlmsTxt } from "../lib/llms-txt";
import { isGroupPageKey } from "../lib/group-pages";
import { routeMarkdown, seoMarkdownPath } from "../lib/route-markdown";
import { GROUP_SEO_ROUTES, INDEXABLE_SEO_ROUTES, SEO_ROUTES, seoAbsoluteUrl, seoRouteSlug } from "../lib/seo-routes";

const ascii = (value: string) => value.replaceAll("\u2011", "-");

const SITE_H1: Record<SeoRouteKey, (m: Messages) => string> = {
  quiz: (m) => m.hubTitle,
  grid: (m) => m.gridTitle,
  connections: (m) => m.connectionsTitle,
  nameGuess: (m) => m.nameGuessTitle,
  wordSearch: (m) => m.wordSearchTitle,
  mapPilot: (m) => m.mapTitle,
  timeline: (m) => m.timelineTitle,
  code: (m) => m.codeTitle,
  crossword: (m) => m.crosswordTitle,
  strands: (m) => m.strandsTitle,
};

function h1Of(route: (typeof INDEXABLE_SEO_ROUTES)[number]): string {
  if (isGroupPageKey(route.key)) return getGroupPageCopy(route.key.slice("group:".length), route.locale).title;
  return SITE_H1[route.key](getMessages(route.locale));
}

describe("route Markdown", () => {
  for (const route of INDEXABLE_SEO_ROUTES) {
    describe(`page ${route.path}`, () => {
      const md = routeMarkdown(route);

      it("opens with the visible H1, the canonical URL and the other language", () => {
        expect(md.startsWith(`# ${ascii(h1Of(route))}\n`)).toBe(true);
        expect(md).toContain(`Canonical: ${seoAbsoluteUrl(route.path)}\n`);
        const also = route.locale === "en" ? "Also in Portuguese:" : "Também em inglês:";
        expect(md).toContain(`${also} ${seoAbsoluteUrl(route.alternatePath)}\n`);
      });

      it("has no placeholder, no U+2011 and no privacy or data link", () => {
        expect(md).not.toContain("undefined");
        expect(md).not.toContain("\u2011");
        expect(md).not.toMatch(/\/data\/|privacidade|\/privacy\//);
      });

      it("has a file name that matches its URL", () => {
        expect(seoMarkdownPath(route)).toBe(`/llms/${seoRouteSlug(route)}.md`);
      });
    });
  }

  for (const route of SEO_ROUTES.filter((r) => r.key !== "quiz")) {
    it(`${route.path} carries the whole FAQ, every data source paragraph and the how-to-play steps`, () => {
      const md = routeMarkdown(route);
      const messages = getMessages(route.locale);
      const copy = messages.about.games[route.key as keyof typeof messages.about.games];
      for (const item of copy.faq) {
        expect(md).toContain(`### ${ascii(item.question)}\n\n${ascii(item.answer)}`);
      }
      for (const paragraph of [...copy.howToPlay, ...copy.dataSources, copy.dataSourcesSummary]) {
        expect(md).toContain(ascii(paragraph));
      }
      expect(md).toMatch(/\n1\. /);
    });
  }

  it("keeps the group facts with the link of their revision", () => {
    for (const route of GROUP_SEO_ROUTES) {
      const md = routeMarkdown(route);
      const copy = getGroupPageCopy(route.key.slice("group:".length), route.locale);
      for (const fact of copy.facts) {
        expect(md).toContain(`${fact.label} [`);
        expect(md).toContain(`](${fact.sourceUrl})`);
        expect(md).toContain(String(fact.revisionId));
      }
      for (const name of copy.currentMembers) expect(md).toContain(`- ${name}\n`);
      for (const member of copy.formerMembers) expect(md).toContain(`**${member.name}**. ${member.note}`);
    }
  });

  it("ends the map page with the map sources and the others with Wikidata and Wikipedia", () => {
    expect(routeMarkdown(SEO_ROUTES.find((r) => r.key === "mapPilot" && r.locale === "en")!)).toContain(
      "Map game sources: official YG schedule; MusicBrainz and Wikidata · CC0; Natural Earth map · public domain.",
    );
    expect(routeMarkdown(SEO_ROUTES.find((r) => r.key === "grid" && r.locale === "en")!)).toContain(
      "Data: [Wikidata · CC0](https://www.wikidata.org/wiki/Wikidata:Copyright) and [Wikipedia · CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)",
    );
  });
});

describe("llms.txt", () => {
  const txt = buildLlmsTxt();

  it("follows the llmstxt.org layout", () => {
    expect(txt.startsWith("# K-pop Quiz\n\n> ")).toBe(true);
    for (const heading of ["## Jogos em português", "## Games in English", "## Páginas de grupo / Group pages", "## Proveniência e licença"]) {
      expect(txt).toContain(`\n${heading}\n`);
    }
  });

  it("lists every route once, with its page and its Markdown file", () => {
    for (const route of INDEXABLE_SEO_ROUTES) {
      const url = seoAbsoluteUrl(route.path);
      expect(txt.split(`](${url})`).length - 1, url).toBe(1);
      expect(txt).toContain(`([Markdown](${seoAbsoluteUrl(seoMarkdownPath(route))}))`);
    }
    expect(txt.match(/^- \[/gm)).toHaveLength(INDEXABLE_SEO_ROUTES.length);
  });

  it("uses the page meta, never undefined, U+2011 or privacy and data links", () => {
    expect(txt).toContain(`[${getMessages("en").meta.grid.title}](https://kpopquiz.online/en/grid/): ${getMessages("en").meta.grid.description}`);
    expect(txt).not.toContain("undefined");
    expect(txt).not.toContain("\u2011");
    expect(txt).not.toMatch(/\]\([^)]*(\/data\/|privacidade|\/privacy\/)/);
  });
});

describe("_headers Link canonical rules", () => {
  const rules = new Map<string, string>();
  let current: string | undefined;
  for (const line of readFileSync(join(import.meta.dirname, "../../public/_headers"), "utf8").split("\n")) {
    if (line.startsWith("/llms/")) current = line.trim();
    else if (current && line.trim().startsWith("Link:")) {
      rules.set(current, line.trim().slice("Link:".length).trim());
      current = undefined;
    }
  }

  it("has one rule per Markdown file pointing to the HTML page", () => {
    for (const route of INDEXABLE_SEO_ROUTES) {
      expect(rules.get(seoMarkdownPath(route)), route.path).toBe(`<${seoAbsoluteUrl(route.path)}>; rel="canonical"`);
    }
  });

  it("has no rule for a file that is not generated", () => {
    const generated = new Set(INDEXABLE_SEO_ROUTES.map(seoMarkdownPath));
    for (const path of rules.keys()) expect(generated.has(path), path).toBe(true);
    expect(rules.size).toBe(generated.size);
  });
});
