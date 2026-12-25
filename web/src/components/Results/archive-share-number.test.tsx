import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import type { VNode } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import wordSearchJson from "../../tests/fixtures/word-search.daily.json";
import strandsJson from "../../tests/fixtures/strands.daily.json";
import { getMessages } from "../../i18n/catalog";
import { archiveShareUrl } from "../../lib/daily-archive";
import { seoShareUrl } from "../../lib/seo-routes";
import type { Locale } from "../../lib/quiz-types";
import type { StrandsPuzzle } from "../../lib/strands-types";
import type { WordSearchPuzzle } from "../../lib/word-search-types";
import { StrandsResult } from "../Strands/StrandsResult";
import { WordSearchResult } from "../WordSearch/WordSearchResult";

const wordSearch = wordSearchJson as unknown as WordSearchPuzzle;
const strands = { ...strandsJson, reference_date: "2026-11-24" } as unknown as StrandsPuzzle;

type Mode = { daily: boolean; archive: boolean };

const GAMES = [
  {
    game: "wordSearch" as const,
    nameKey: "gameWordSearch" as const,
    header: { "pt-BR": "K-pop Quiz #1 · Caça-palavras", en: "K-pop Quiz #1 · Word search" },
    date: wordSearch.reference_date,
    total: wordSearch.words.length,
    render: (locale: Locale, mode: Mode): VNode => (
      <WordSearchResult puzzle={wordSearch} locale={locale} elapsedSeconds={60} foundCount={1} {...mode} />
    ),
  },
  {
    game: "strands" as const,
    nameKey: "gameStrands" as const,
    header: { "pt-BR": "K-pop Quiz #2 · Palavras conectadas", en: "K-pop Quiz #2 · Strands" },
    date: strands.reference_date,
    total: strands.words.length,
    render: (locale: Locale, mode: Mode): VNode => (
      <StrandsResult puzzle={strands} locale={locale} elapsedSeconds={60} foundCount={1} spangramFound={false} {...mode} />
    ),
  },
];

describe("share text header by kind of match", () => {
  const writeText = vi.fn<Clipboard["writeText"]>(async (_text: string) => {});

  beforeEach(() => {
    writeText.mockClear();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  function sharedText(view: VNode): string {
    render(view);
    fireEvent.click(screen.getByTestId("end-actions-share"));
    return writeText.mock.calls[0]![0];
  }

  describe.each(["pt-BR", "en"] as const)("%s", (locale) => {
    describe.each(GAMES)("$game", ({ game, nameKey, header, date, total, render: view }) => {
      const name = getMessages(locale)[nameKey];
      const score = `1/${total} (01:00)`;
      const numbered = header[locale];

      it("numbers an archived day and links to it", () => {
        expect(sharedText(view(locale, { daily: false, archive: true }))).toBe(
          `${numbered}\n${score}\n${archiveShareUrl(game, date, locale)}`,
        );
      });

      it("keeps the daily text", () => {
        expect(sharedText(view(locale, { daily: true, archive: false }))).toBe(
          `${numbered}\n${score}\n${seoShareUrl(game, locale)}`,
        );
      });

      it("leaves free play unnumbered", () => {
        expect(sharedText(view(locale, { daily: false, archive: false }))).toBe(
          `${name}\n${score}\n${seoShareUrl(game, locale)}`,
        );
      });
    });
  });
});
