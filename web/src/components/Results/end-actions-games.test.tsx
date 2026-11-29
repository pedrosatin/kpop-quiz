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
import { getMessages } from "../../i18n/catalog";
import type { ConnectionsPuzzle, IntersectionGrid, Locale, NameGuessPuzzle, TimelinePuzzle } from "../../lib/quiz-types";
import type { WordSearchPuzzle } from "../../lib/word-search-types";
import type { StrandsPuzzle } from "../../lib/strands-types";
import type { CrosswordPuzzle } from "../../data/crossword";
import type { CodeGroupsPuzzle } from "../../data/code-groups";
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
const codeGroups = codeGroupsJson as unknown as CodeGroupsPuzzle;

function gridCells(): Record<string, GridCellState> {
  const cells: Record<string, GridCellState> = {};
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells[cellKey(r, c)] = { solved: false, failed: false };
  return cells;
}

const GAMES: [string, (locale: Locale) => VNode][] = [
  ["quiz (general)", (locale) => (
    <QuizResult score={800} messages={getMessages(locale)} locale={locale} onRestart={() => {}} totalQuestions={10} correctCount={8} />
  )],
  ["quiz (daily)", (locale) => (
    <QuizResult score={800} messages={getMessages(locale)} locale={locale} onRestart={() => {}} totalQuestions={10} correctCount={8} dailyDate="2026-11-10" />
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
    <TimelineResults score={0} results={[]} events={timeline.events} shareText="K-pop Quiz" referenceDate={timeline.reference_date} locale={locale} />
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
      resultRef={{ current: null }}
      shareText="K-pop Quiz"
    />
  )],
  ["strands", (locale) => (
    <StrandsResult puzzle={strands} locale={locale} elapsedSeconds={60} foundCount={0} spangramFound={false} />
  )],
];

const NAVIGATORS = [
  ["with navigator.share", () => ({ share: vi.fn(), clipboard: { writeText: vi.fn() } }), "share"],
  ["without navigator.share", () => ({ clipboard: { writeText: vi.fn() } }), "copyResult"],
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
