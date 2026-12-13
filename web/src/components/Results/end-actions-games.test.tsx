import { cleanup, render, screen, within } from "@testing-library/preact";
import type { VNode } from "preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import connectionsJson from "../../tests/fixtures/connections.daily.json";
import gridJson from "../../tests/fixtures/grid.daily.json";
import timelineJson from "../../tests/fixtures/timeline.daily.json";
import wordSearchJson from "../../tests/fixtures/word-search.daily.json";
import strandsJson from "../../tests/fixtures/strands.daily.json";
import nameGuessJson from "../../tests/fixtures/name-guess.daily.json";
import crosswordJson from "../../../public/data/crossword-pilot.json";
import codeGroupsJson from "../../../public/data/code-groups.pilot.json";
import dailySessionJson from "../../tests/fixtures/session.daily.pt-BR.standard.8c1ff312324883f8b724318e6bf7c132293eb9ee53ff8f8e0e5c2072562738f4.json";
import generalSessionJson from "../../tests/fixtures/session.pt-BR.standard.cfd5c3457b985e8171255a5b4fe7b8328ef25c5f5d9e5a4632f5179120fc1d47.json";
import { getMessages } from "../../i18n/catalog";
import type { ConnectionsPuzzle, IntersectionGrid, Locale, NameGuessPuzzle, QuizSession, TimelinePuzzle } from "../../lib/quiz-types";
import type { WordSearchPuzzle } from "../../lib/word-search-types";
import type { StrandsPuzzle } from "../../lib/strands-types";
import type { CrosswordPuzzle } from "../../data/crossword";
import { QuizResult } from "../Quiz/QuizResult";
import { ConnectionsResults } from "../Connections/ConnectionsResults";
import { GridResults } from "../Grid/GridResults";
import { cellKey, type GridCellState } from "../Grid/types";
import { CrosswordResult } from "../Crossword/CrosswordResult";
import { WordSearchResult } from "../WordSearch/WordSearchResult";
import { TimelineResults } from "../Timeline/TimelineResults";
import { NameGuessResults } from "../NameGuess/NameGuessResults";
import { CodeGroupsResult } from "../CodeGroups/code-groups-result";
import { StrandsResult } from "../Strands/StrandsResult";

const connections = connectionsJson as unknown as ConnectionsPuzzle;
const grid = gridJson as unknown as IntersectionGrid;
const timeline = timelineJson as unknown as TimelinePuzzle;
const wordSearch = wordSearchJson as unknown as WordSearchPuzzle;
const strands = strandsJson as unknown as StrandsPuzzle;
const nameGuess = nameGuessJson as unknown as NameGuessPuzzle;
const crossword = crosswordJson as unknown as CrosswordPuzzle;
const codeGroups = codeGroupsJson;
const dailySession = dailySessionJson as unknown as QuizSession;
const generalSession = generalSessionJson as unknown as QuizSession;

function gridCells(): Record<string, GridCellState> {
  const cells: Record<string, GridCellState> = {};
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells[cellKey(r, c)] = { solved: false, failed: false };
  return cells;
}

const GAMES: [string, (locale: Locale) => VNode][] = [
  ["quiz (general)", (locale) => (
    <QuizResult score={800} messages={getMessages(locale)} locale={locale} onRestart={() => {}} totalQuestions={10} correctCount={8} session={generalSession} />
  )],
  ["quiz (daily)", (locale) => (
    <QuizResult score={800} messages={getMessages(locale)} locale={locale} onRestart={() => {}} totalQuestions={10} correctCount={8} dailyDate="2026-11-10" session={dailySession} />
  )],
  ["connections", (locale) => (
    <ConnectionsResults
      puzzle={connections}
      gameStatus="won"
      guessHistory={connections.categories.map((c) => c.item_ids)}
      mistakesRemaining={4}
      locale={locale}
      messages={getMessages(locale)}
    />
  )],
  ["connections (archive day)", (locale) => (
    <ConnectionsResults
      puzzle={connections}
      gameStatus="won"
      guessHistory={connections.categories.map((c) => c.item_ids)}
      mistakesRemaining={4}
      locale={locale}
      messages={getMessages(locale)}
      archive
    />
  )],
  ["grid", (locale) => (
    <GridResults grid={grid} challengeDate={grid.reference_date} cellStates={gridCells()} guessesUsed={9} locale={locale} messages={getMessages(locale)} />
  )],
  ["crossword", (locale) => (
    <CrosswordResult
      puzzle={crossword}
      locale={locale}
      messages={getMessages(locale)}
      values={{}}
      status="revealed"
      checks={0}
      correctWords={0}
      onCopied={() => {}}
      onShareFailed={() => {}}
    />
  )],
  ["word search", (locale) => (
    <WordSearchResult puzzle={wordSearch} locale={locale} elapsedSeconds={60} />
  )],
  ["timeline", (locale) => (
    <TimelineResults score={0} results={[]} events={timeline.events} shareText="K-pop Quiz" referenceDate={timeline.reference_date} puzzleId={timeline.puzzle_id} locale={locale} />
  )],
  ["name guess", (locale) => (
    <NameGuessResults
      puzzle={nameGuess}
      guesses={[]}
      feedbacks={[]}
      status="lost"
      locale={locale}
      highContrast={false}
      t={getMessages(locale).nameGuess}
    />
  )],
  ["code groups", (locale) => (
    <CodeGroupsResult
      puzzle={codeGroups}
      locale={locale}
      messages={getMessages(locale)}
      won={false}
      attemptsUsed={codeGroups.max_attempts}
      nameByQid={new Map()}
      titleRef={{ current: null }}
      shareText="K-pop Quiz"
    />
  )],
  ["strands", (locale) => (
    <StrandsResult puzzle={strands} locale={locale} elapsedSeconds={60} foundCount={0} spangramFound={false} />
  )],
];

const REPORTS: Record<string, { game: string; date: string; puzzleId: string; source: string }> = {
  "quiz (general)": {
    game: "quiz",
    date: generalSession.questions[0]!.reference_date,
    puzzleId: generalSession.session_id,
    source: generalSession.questions[0]!.evidence[0]!.source_url,
  },
  "quiz (daily)": {
    game: "quiz",
    date: "2026-11-10",
    puzzleId: dailySession.session_id,
    source: dailySession.questions[0]!.evidence[0]!.source_url,
  },
  connections: {
    game: "connections",
    date: connections.reference_date,
    puzzleId: connections.puzzle_id,
    source: connections.categories[0]!.evidence[0]!.source_url,
  },
  "connections (archive day)": {
    game: "connections",
    date: connections.reference_date,
    puzzleId: connections.puzzle_id,
    source: connections.categories[0]!.evidence[0]!.source_url,
  },
  grid: { game: "grid", date: grid.reference_date, puzzleId: grid.grid_id, source: grid.cells[0]!.evidence[0]!.source_url },
  crossword: {
    game: "crossword",
    date: crossword.reference_date,
    puzzleId: crossword.puzzle_id,
    source: crossword.entries[0]!.sources[0]!.url,
  },
  "word search": {
    game: "wordSearch",
    date: wordSearch.reference_date,
    puzzleId: wordSearch.puzzle_id,
    source: wordSearch.words[0]!.evidence[0]!.source_url,
  },
  timeline: {
    game: "timeline",
    date: timeline.reference_date,
    puzzleId: timeline.puzzle_id,
    source: timeline.events[0]!.evidence[0]!.source_url,
  },
  "name guess": {
    game: "nameGuess",
    date: nameGuess.reference_date,
    puzzleId: nameGuess.puzzle_id,
    source: nameGuess.target.evidence[0]!.source_url,
  },
  "code groups": {
    game: "code",
    date: codeGroups.reference_date,
    puzzleId: codeGroups.puzzle_id,
    source: codeGroups.symbols[0]!.source.url,
  },
  strands: {
    game: "strands",
    date: strands.reference_date,
    puzzleId: strands.puzzle_id,
    source: strands.words.find((word) => word.evidence?.length)!.evidence![0]!.source_url,
  },
};

const NAVIGATORS = [
  ["with navigator.share", () => ({ share: vi.fn<Navigator["share"]>(), clipboard: { writeText: vi.fn<Clipboard["writeText"]>() } }), "share"],
  ["without navigator.share", () => ({ clipboard: { writeText: vi.fn<Clipboard["writeText"]>() } }), "copyResult"],
] as const;

describe("end actions in every game", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  describe.each(["pt-BR", "en"] as const)("%s", (locale) => {
    describe.each(NAVIGATORS)("%s", (_, navigatorStub, labelKey) => {
      it.each(GAMES)("%s labels share the same way, first and primary", (_game, renderGame) => {
        vi.stubGlobal("navigator", navigatorStub());
        render(renderGame(locale));

        const actions = screen.getAllByTestId("end-actions");
        expect(actions).toHaveLength(1);
        const share = within(actions[0]!).getAllByRole("button")[0]!;
        expect(share).toBe(screen.getByTestId("end-actions-share"));
        expect(share).toHaveClass("btn-primary");
        expect(share).toHaveTextContent(new RegExp(`^${getMessages(locale)[labelKey]}$`));
      });
    });
  });
});

describe("wrong-answer report in every game", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 404 })));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("covers every game in the table", () => {
    expect(GAMES.map(([game]) => game).toSorted()).toEqual(Object.keys(REPORTS).toSorted());
  });

  describe.each(["pt-BR", "en"] as const)("%s", (locale) => {
    it.each(GAMES)("%s passes the board's game, date, id and a source revision", (game, renderGame) => {
      vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn<Clipboard["writeText"]>() } });
      render(renderGame(locale));
      const expected = REPORTS[game]!;
      const t = getMessages(locale).reportAnswer;

      const link = screen.getByRole("link", { name: t.link });
      expect(link).toHaveAccessibleDescription(t.notice);
      const href = link.getAttribute("href")!;
      const url = new URL(href);
      expect(url.searchParams.get("title")).toBe(t.title(expected.game as never, expected.date));
      const body = url.searchParams.get("body")!;
      expect(body).toContain(`(\`${expected.game}\`)`);
      expect(body).toContain(`${t.date}: ${expected.date}`);
      expect(body).toContain(`puzzle_id: \`${expected.puzzleId}\``);
      expect(body).toContain(`${t.locale}: ${locale}`);
      expect(body).toContain(`  - ${expected.source}`);
      expect(href.length).toBeLessThan(8000);

      expect(body).not.toMatch(/\d+\/\d+/);
      expect(body).not.toMatch(/[🟩🟥🟨🟦🟪■□]/u);
    });
  });
});
