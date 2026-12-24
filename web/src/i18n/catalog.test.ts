import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ARCHIVE_GAMES } from "../lib/daily-archive";
import { getMessages, type Messages, type SeoRouteKey } from "./catalog";
import type { GameAboutKey } from "./game-about";

const ROUTE_KEYS: SeoRouteKey[] = [
  "quiz",
  "grid",
  "connections",
  "nameGuess",
  "wordSearch",
  "mapPilot",
  "timeline",
  "code",
  "crossword",
  "strands",
];

const GAME_ABOUT_KEYS: GameAboutKey[] = ["grid", "connections", "nameGuess", "wordSearch", "mapPilot", "timeline", "code", "crossword", "strands"];

const GAME_H1: Record<GameAboutKey, (messages: Messages) => string> = {
  grid: (messages) => messages.gridTitle,
  connections: (messages) => messages.connectionsTitle,
  nameGuess: (messages) => messages.nameGuessTitle,
  wordSearch: (messages) => messages.wordSearchTitle,
  mapPilot: (messages) => messages.mapTitle,
  timeline: (messages) => messages.timelineTitle,
  code: (messages) => messages.codeTitle,
  crossword: (messages) => messages.crosswordTitle,
  strands: (messages) => messages.strandsTitle,
};

function wordCount(text: string): number {
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

const TITLE_SUFFIX = " | K-pop Quiz";

describe("SEO meta catalog", () => {
  for (const key of ROUTE_KEYS) {
    it(`defines meta for route "${key}" in both locales`, () => {
      for (const locale of ["pt-BR", "en"] as const) {
        const meta = getMessages(locale).meta[key];
        expect(meta.title.length, `${locale}.${key}.title`).toBeGreaterThan(0);
        expect(meta.description.length, `${locale}.${key}.description`).toBeGreaterThan(0);
      }
    });
  }

  for (const key of ROUTE_KEYS) {
    it(`keeps "${key}" titles/descriptions within length budgets`, () => {
      for (const locale of ["pt-BR", "en"] as const) {
        const meta = getMessages(locale).meta[key];
        expect(
          meta.title.length + TITLE_SUFFIX.length,
          `${locale}.${key}.title (${meta.title})`,
        ).toBeLessThanOrEqual(60);
        expect(
          meta.description.length,
          `${locale}.${key}.description (${meta.description})`,
        ).toBeLessThanOrEqual(155);
      }
    });
  }

  for (const locale of ["pt-BR", "en"] as const) {
    it(`keeps ${locale} archive index titles within 60 characters with the suffix`, () => {
      const { gameArchive } = getMessages(locale);
      for (const game of ARCHIVE_GAMES) {
        const title = gameArchive.metaTitle(game);
        expect(title.length + TITLE_SUFFIX.length, `${locale}.${game} (${title})`).toBeLessThanOrEqual(60);
        expect(title).toContain("K-pop");
      }
    });
  }
});

const KPOP_TOKEN = /K[\u2011-]pop/;

function collectStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(collectStrings);
  return [];
}

describe("game page copy", () => {
  it.each(GAME_ABOUT_KEYS)("names K-pop in the %s h1 in both locales", (key) => {
    for (const locale of ["pt-BR", "en"] as const) {
      expect(GAME_H1[key](getMessages(locale))).toMatch(KPOP_TOKEN);
    }
  });

  it("keeps Wordle only in name-guess page meta, archive index meta and one FAQ entry", () => {
    expect(getMessages("pt-BR").meta.nameGuess.title).toContain("Wordle de K-pop");
    expect(getMessages("pt-BR").meta.nameGuess.description).toContain("Wordle de K-pop");
    expect(getMessages("en").meta.nameGuess.title).toContain("K-pop Wordle");
    expect(getMessages("en").meta.nameGuess.description).toContain("K-pop Wordle");
    expect(getMessages("pt-BR").gameArchive.metaTitle("nameGuess")).toContain("Wordle");
    expect(getMessages("pt-BR").gameArchive.metaDescription("nameGuess")).toContain("Wordle");
    expect(getMessages("en").gameArchive.metaTitle("nameGuess")).toContain("Wordle");
    expect(getMessages("en").gameArchive.metaDescription("nameGuess")).toContain("Wordle");

    for (const locale of ["pt-BR", "en"] as const) {
      const messages = getMessages(locale);
      const visible = [
        messages.gameNameGuess,
        messages.nameGuessTitle,
        messages.nameGuessEyebrow,
        messages.nameGuessIntro,
        messages.overview.games.nameGuess.title,
        messages.overview.games.nameGuess.description,
        messages.overview.archivesTitle,
        messages.gameArchive.title("nameGuess"),
        messages.gameArchive.intro,
        messages.gameArchive.link,
        ...messages.about.games.nameGuess.howToPlay,
        messages.about.games.nameGuess.howToPlayHeading,
        messages.about.games.nameGuess.dataSourcesHeading,
        messages.about.games.nameGuess.faqHeading,
      ].join("\n");
      expect(visible).not.toMatch(/Wordle/i);

      for (const game of ARCHIVE_GAMES) {
        if (game === "nameGuess") continue;
        expect(messages.gameArchive.metaTitle(game)).not.toMatch(/Wordle/i);
        expect(messages.gameArchive.metaDescription(game)).not.toMatch(/Wordle/i);
      }

      const wordleFaq = messages.about.games.nameGuess.faq.filter((item) =>
        /Wordle/i.test(`${item.question} ${item.answer}`),
      );
      expect(wordleFaq).toHaveLength(1);
      expect(wordleFaq[0]?.question).toBe(
        locale === "en" ? "Is this a K-pop Wordle?" : "É um Wordle de K-pop?",
      );
    }
  });

  it("names the grid without intersections and mentions spangram only once in parentheses", () => {
    for (const locale of ["pt-BR", "en"] as const) {
      const messages = getMessages(locale);
      const gridVisible = [
        messages.gridTitle,
        messages.overview.games.grid.title,
        messages.about.games.grid.howToPlayHeading,
        messages.about.games.grid.dataSourcesHeading,
        messages.about.games.grid.faqHeading,
      ].join("\n");
      expect(gridVisible).not.toMatch(/interse|Intersection/i);
      expect(messages.gridTitle).toMatch(locale === "pt-BR" ? /Grade de grupos/ : /Group Grid/);

      const strandsVisible = [
        messages.strandsEyebrow,
        messages.strandsIntro,
        messages.strands.spangramLabel,
        messages.strands.spangramFound,
        messages.strands.spangramPending,
        messages.strands.progressAnnouncement(1, 2, false),
        messages.strands.spangramFeedback("x", 1, 2),
        messages.overview.games.strands.description,
        ...messages.strandsHowToPlay,
        ...messages.about.games.strands.howToPlay,
        ...messages.about.games.strands.dataSources,
        ...messages.about.games.strands.faq.flatMap((item) => [item.question, item.answer]),
        messages.statsWinRule.strands,
      ].join("\n");
      const spangramMentions = strandsVisible.match(/spangram/gi) ?? [];
      expect(spangramMentions).toHaveLength(1);
      expect(messages.strandsEyebrow).toMatch(/\(spangram\)/i);
      expect(strandsVisible).toMatch(locale === "pt-BR" ? /palavra-chave do tema/i : /theme phrase/i);
    }
  });

  it("uses U+2011 in narrow UI eyebrows/intros and keeps ASCII in SEO, JSON-LD and share text", () => {
    for (const locale of ["pt-BR", "en"] as const) {
      const messages = getMessages(locale);
      expect(messages.connectionsEyebrow).toContain("K\u2011pop");
      expect(messages.connectionsIntro).toContain("K\u2011pop");
      expect(messages.timelineIntro).toContain("K\u2011pop");
      expect(messages.connectionsTitle).toContain("K-pop");
      expect(messages.connectionsTitle).not.toContain("\u2011");
      expect(messages.gameNavLabel).toContain("K-pop");
      expect(messages.gameNavLabel).not.toContain("\u2011");
      expect(messages.meta.nameGuess.title).toContain("K-pop");
      expect(messages.meta.nameGuess.title).not.toContain("\u2011");
      expect(messages.meta.nameGuess.description).not.toContain("\u2011");
      expect(messages.dailySetShareHeader("2026-11-29")).toContain("K-pop");
      expect(messages.dailySetShareHeader("2026-11-29")).not.toContain("\u2011");
      expect(messages.nameGuessShareHeader("2026-11-29", "1/6")).toContain("K-pop");
      expect(messages.nameGuessShareHeader("2026-11-29", "1/6")).not.toContain("\u2011");
      for (const game of ["grid", "connections", "nameGuess", "wordSearch", "timeline", "code", "crossword", "strands"] as const) {
        expect(messages.gameArchive.metaTitle(game)).toContain("K-pop");
        expect(messages.gameArchive.metaTitle(game)).not.toContain("\u2011");
      }
      expect(messages.reportAnswer.intro).toContain("K-pop");
      expect(messages.reportAnswer.intro).not.toContain("\u2011");
      for (const text of [
        ...collectStrings(messages.meta),
        ...collectStrings(messages.overview),
        ...collectStrings(messages.about),
      ]) {
        expect(text).not.toContain("\u2011");
      }
    }
  });

  it.each(GAME_ABOUT_KEYS)("gives %s 300 to 500 words of static text with 3 to 4 FAQ entries", (key) => {
    for (const locale of ["pt-BR", "en"] as const) {
      const about = getMessages(locale).about;
      const copy = about.games[key];
      const text = [
        copy.howToPlayHeading,
        ...copy.howToPlay,
        copy.dataSourcesHeading,
        copy.dataSourcesSummary,
        about.dataSourcesDetailsLabel,
        ...copy.dataSources,
        copy.faqHeading,
        ...copy.faq.flatMap((item) => [item.question, item.answer]),
      ].join(" ");
      const words = wordCount(text);
      expect(words, `${locale}.${key}`).toBeGreaterThanOrEqual(300);
      expect(words, `${locale}.${key}`).toBeLessThanOrEqual(500);
      expect(copy.faq.length).toBeGreaterThanOrEqual(3);
      expect(copy.faq.length).toBeLessThanOrEqual(4);
    }
  });

  it.each(GAME_ABOUT_KEYS)("opens %s data sources in plain language without jargon", (key) => {
    const jargon = /\b(solver|hash|gerador|generator|UTC)\b/i;
    for (const locale of ["pt-BR", "en"] as const) {
      const summary = getMessages(locale).about.games[key].dataSourcesSummary;
      expect(summary, `${locale}.${key} summary`).not.toMatch(jargon);
      expect(summary.trim().length, `${locale}.${key} summary`).toBeGreaterThan(20);
    }
  });

  it("keeps decorative dashes out of the static game text", () => {
    for (const locale of ["pt-BR", "en"] as const) {
      const text = JSON.stringify(getMessages(locale).about);
      expect(text).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it.each(GAME_ABOUT_KEYS)("names the game in the %s H2 sections", (key) => {
    for (const locale of ["pt-BR", "en"] as const) {
      const copy = getMessages(locale).about.games[key];
      for (const heading of [copy.howToPlayHeading, copy.dataSourcesHeading, copy.faqHeading]) {
        expect(heading, `${locale}.${key} heading`).toMatch(KPOP_TOKEN);
      }
      expect(copy.howToPlayHeading).toMatch(/^(Como jogar |How to play )/);
      expect(copy.dataSourcesHeading).toMatch(/^(De onde vêm os dados |Where the .+ data comes from$)/);
      expect(copy.faqHeading).toMatch(/^(Perguntas sobre |.+ FAQ$)/);
    }
  });
});

const HOW_TO_PLAY_KEYS = [
  "quizHowToPlay",
  "gridHowToPlay",
  "connectionsHowToPlay",
  "nameGuessHowToPlay",
  "wordSearchHowToPlay",
  "mapHowToPlay",
] as const;

describe("how to play catalog", () => {
  for (const key of HOW_TO_PLAY_KEYS) {
    it(`defines 3 to 4 steps for "${key}" with the same count in both locales`, () => {
      const pt = getMessages("pt-BR")[key];
      const en = getMessages("en")[key];
      expect(pt.length).toBeGreaterThanOrEqual(3);
      expect(pt.length).toBeLessThanOrEqual(4);
      expect(en.length).toBe(pt.length);
      for (const step of [...pt, ...en]) {
        expect(step.trim().length).toBeGreaterThan(0);
      }
    });
  }
});

describe("UI copy", () => {
  it("credits the author with a link to the author site, in the page language", () => {
    expect(getMessages("pt-BR").authorCredit).toBe("Feito por Pedro Satin");
    expect(getMessages("en").authorCredit).toBe("Made by Pedro Satin");
    const layout = readFileSync(join(import.meta.dirname, "../layouts/BaseLayout.astro"), "utf8");
    expect(layout).toContain('href="https://pedrosatin.com">{messages.authorCredit}');
    expect(layout).toContain('href="https://github.com/pedrosatin"');
    expect(layout).not.toContain("Criado por");
  });

  it("defines a skip link for every route and the privacy page", () => {
    for (const locale of ["pt-BR", "en"] as const) {
      const { skipLinks } = getMessages(locale);
      for (const key of [...ROUTE_KEYS, "privacy"] as const) {
        expect(skipLinks[key].length, `${locale}.skipLinks.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it("keeps internal jargon out of user-facing strings", () => {
    const collect = (value: unknown): string[] => {
      if (typeof value === "string") return [value];
      if (Array.isArray(value)) return value.flatMap(collect);
      if (value && typeof value === "object") return Object.values(value).flatMap(collect);
      return [];
    };
    const text = [...collect(getMessages("pt-BR")), ...collect(getMessages("en"))].join("\n");
    expect(text).not.toMatch(/entidade|entity|auditad|audited|retorno de cores|grade temática/i);
  });
});
