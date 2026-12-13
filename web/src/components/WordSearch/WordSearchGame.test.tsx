import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import validPuzzleJson from "../../tests/fixtures/word-search.daily.json";
import type { WordSearchPuzzle, WordSearchWord } from "../../lib/word-search-types";
import { WordSearchGame } from "./WordSearchGame";
import { wordSources } from "./WordSearchResult";
import { getMessages } from "../../i18n/catalog";
import { generateWordSearchShareSummary } from "./utils";
import { loadPlayerStats, markGameMatchRecorded } from "../../lib/player-stats";
import { formatCalendarDate } from "../../lib/format-date";
import { dayAfter, onDay, resetStaleDaily, serveDailyBoard, trackDailyParam } from "../../test/stale-daily";

const puzzle = validPuzzleJson as unknown as WordSearchPuzzle;
const pt = getMessages("pt-BR");
const tPt = pt.wordSearch;

function cell(row: number, col: number): HTMLElement {
  return screen.getByLabelText(new RegExp(`^Linha ${row + 1}, coluna ${col + 1},`));
}

// Drags from the first letter of a word to the last one.
function select(word: WordSearchWord): void {
  fireEvent.pointerDown(cell(word.start_row, word.start_col));
  fireEvent.pointerUp(cell(word.end_row, word.end_col));
}

function findAll(): void {
  for (const w of puzzle.words) select(w);
}

function liveRegion(container: Element): HTMLElement {
  return container.querySelector<HTMLElement>(".game-actions .game-actions-message[role='status'][aria-live='polite']")!;
}

const PITCH = 26;
const center = (index: number) => index * PITCH + 12;

/** Lays the cells out as 24px squares every 26px, as jsdom has no layout. */
function layOutCells(): () => void {
  const spy = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const row = Number(this.dataset.row ?? 0);
    const col = Number(this.dataset.col ?? 0);
    const x = col * PITCH;
    const y = row * PITCH;
    return { x, y, left: x, top: y, width: 24, height: 24, right: x + 24, bottom: y + 24, toJSON: () => ({}) };
  });
  return () => spy.mockRestore();
}

function storeFinished(): void {
  localStorage.setItem(
    `kpop-word-search-${puzzle.puzzle_id}`,
    JSON.stringify({
      foundWordIds: puzzle.words.map((w) => w.id),
      elapsedSeconds: 125,
      status: "completed",
      easyMode: false,
    }),
  );
}

describe("WordSearchGame component", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders theme title, counter, timer, grid, and word list", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);

    expect(screen.getByText("Integrantes do grupo Super Junior-T")).toBeInTheDocument();
    expect(screen.getByTestId("found-counter")).toHaveTextContent(tPt.progress(0, puzzle.words.length));
    expect(screen.getByTestId("timer-display")).toBeInTheDocument();
    expect(screen.getByRole("grid", { name: tPt.gridLabel })).toBeInTheDocument();
    expect(screen.getByRole("complementary", { name: tPt.wordsHeading })).toBeInTheDocument();
  });

  it("keeps the word list heading free of a second counter", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);

    expect(screen.getByRole("heading", { name: tPt.wordsHeading })).toHaveTextContent(/^Palavras$/);
  });

  it("shows only the letter count when every clue repeats the same text", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);

    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    const item = document.querySelector(`[data-word-id="${target.id}"]`)!;
    expect(item).toHaveTextContent(tPt.lettersCount(target.word.length));
    expect(item).not.toHaveTextContent("Integrante do grupo");
  });

  it("shows each clue when the clues differ", () => {
    const words = puzzle.words.map((w, i) => ({
      ...w,
      clue: { "pt-BR": `Pista ${i}`, en: `Clue ${i}` },
    }));
    render(<WordSearchGame locale="pt-BR" puzzle={{ ...puzzle, words }} />);

    const first = document.querySelector(`[data-word-id="${words[0]!.id}"]`)!;
    expect(first).toHaveTextContent(`Pista 0 (${tPt.lettersCount(words[0]!.word.length)})`);
  });

  it("selects a word via pointer interactions and marks it found", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);

    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    const startCell = screen.getByLabelText(new RegExp(`^Linha ${target.start_row + 1}, coluna ${target.start_col + 1},`));
    const endCell = screen.getByLabelText(new RegExp(`^Linha ${target.end_row + 1}, coluna ${target.end_col + 1},`));

    fireEvent.pointerDown(startCell);
    fireEvent.pointerEnter(endCell);
    fireEvent.pointerUp(endCell);

    expect(screen.getByTestId("found-counter")).toHaveTextContent(tPt.progress(1, puzzle.words.length));
    const wordItem = document.querySelector(`[data-word-id="${target.id}"]`);
    expect(wordItem).toHaveClass("is-found");
  });

  it("finds a word dragged by touch from coordinates, wherever the browser sends the events", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!; // column 10, rows 7 to 0
    const startCell = cell(target.start_row, target.start_col);
    const grid = screen.getByRole("grid");
    const restore = layOutCells();

    try {
      // Touch keeps targeting the first cell; only the coordinates say where
      // the finger is. It strays beside the column and lifts past the top.
      fireEvent.pointerDown(startCell, { clientX: center(10), clientY: center(7), buttons: 1 });
      fireEvent.pointerMove(startCell, { clientX: center(10) + 9, clientY: center(3), buttons: 1 });
      fireEvent.pointerMove(grid, { clientX: center(10) - 8, clientY: -20, buttons: 1 });
      fireEvent.pointerUp(startCell, { clientX: center(10) - 8, clientY: -20 });
    } finally {
      restore();
    }

    expect(screen.getByTestId("found-counter")).toHaveTextContent(tPt.progress(1, puzzle.words.length));
    expect(document.querySelector(`[data-word-id="${target.id}"]`)).toHaveClass("is-found");
  });

  it("starts on the nearest cell when a tap lands in the gap between two cells", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    const grid = screen.getByRole("grid");
    const restore = layOutCells();

    try {
      // Cells are 24px every 26px: x = center(3) + 12.6 is in the gap, nearer column 3.
      fireEvent.pointerDown(grid, { clientX: center(3) + 12.6, clientY: center(2) });
      fireEvent.pointerUp(grid, { clientX: center(3) + 12.6, clientY: center(2) });
    } finally {
      restore();
    }

    expect(cell(2, 3)).toHaveClass("is-anchor");
  });
  it("toggles easy mode and hides/reveals word names", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);

    // In normal mode (default), names are hidden
    expect(screen.queryByText("Shindong")).not.toBeInTheDocument();

    const toggleBtn = screen.getByRole("button", { name: tPt.showWords });
    fireEvent.click(toggleBtn);

    // In easy mode, names are revealed
    expect(screen.getByText("Shindong")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: tPt.hideWords })).toBeInTheDocument();

    // Toggle back to normal mode
    fireEvent.click(screen.getByRole("button", { name: tPt.hideWords }));
    expect(screen.queryByText("Shindong")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: tPt.showWords })).toBeInTheDocument();
  });

  it("selects a word via two clicks on the grid", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);

    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    const startCell = screen.getByLabelText(new RegExp(`^Linha ${target.start_row + 1}, coluna ${target.start_col + 1},`));
    const endCell = screen.getByLabelText(new RegExp(`^Linha ${target.end_row + 1}, coluna ${target.end_col + 1},`));

    // First click: anchor
    fireEvent.pointerDown(startCell);
    fireEvent.pointerUp(startCell);

    // Second click: confirm
    fireEvent.pointerDown(endCell);
    fireEvent.pointerUp(endCell);

    expect(screen.getByTestId("found-counter")).toHaveTextContent(tPt.progress(1, puzzle.words.length));
    const wordItem = document.querySelector(`[data-word-id="${target.id}"]`);
    expect(wordItem).toHaveClass("is-found");
    // Once found, the real name is visible even in normal mode with check icon
    expect(screen.getByText("Shindong")).toBeInTheDocument();
  });

  it("offers no sources while the puzzle is in progress, since they name the words", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    select(puzzle.words[0]!);

    expect(screen.queryByRole("button", { name: pt.showSource })).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("marks found words in text and color class, not color alone", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    select(target);

    const item = document.querySelector(`[data-word-id="${target.id}"]`)!;
    expect(item).toHaveClass("is-found");
    expect(item.className).toMatch(/color-\d/);
    expect(item).toHaveTextContent(`Shindong, ${tPt.foundState}`);
  });

  it("asynchronously loads puzzle when omitted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        // A new object per load, like a parsed response.
        json: async () => structuredClone(puzzle),
      })
    );

    render(<WordSearchGame locale="pt-BR" baseUrl="http://localhost:3000" />);
    expect(screen.getByText(tPt.loading)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId("found-counter")).toBeInTheDocument();
    });
  });

  it("shows error and retry button on fetch failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      })
    );

    render(<WordSearchGame locale="pt-BR" baseUrl="http://localhost:3000" />);

    await waitFor(() => {
      expect(screen.getByText(tPt.artifactMissing)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: tPt.retry })).toBeInTheDocument();
    });
    expect(screen.getByTestId("game-missing")).toHaveAttribute("data-error-kind", "missing");
    expect(screen.getByTestId("game-retry")).toHaveTextContent(tPt.retry);
  });
});

describe("WordSearch action bar", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("mounts the live region in the bar with the instructions, and keeps the progress out of it", () => {
    const { container } = render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    const bar = container.querySelector(".game-actions")!;
    const region = liveRegion(container);

    expect(region).toHaveTextContent(tPt.selectionHint);
    expect(bar.querySelector(".word-search-progress")).toBeInTheDocument();
    expect(bar.lastElementChild).toBe(within(bar as HTMLElement).getByRole("button", { name: "Desistir" }));
    expect(within(bar as HTMLElement).getByTestId("found-counter")).toHaveTextContent(tPt.progress(0, puzzle.words.length));
    expect(region).not.toContainElement(screen.getByTestId("found-counter"));
    expect(region.querySelector("button")).toBeNull();
    // The bar is the last part of the card, after the grid and the words.
    expect(bar.parentElement!.lastElementChild).toBe(bar);
    expect(bar.compareDocumentPosition(screen.getByRole("grid")) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  it("shows the selection in the bar while it grows", () => {
    const { container } = render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;

    fireEvent.pointerDown(cell(target.start_row, target.start_col));
    fireEvent.pointerUp(cell(target.start_row, target.start_col));
    expect(liveRegion(container)).toHaveTextContent("Início: S. Marque essa letra de novo para cancelar.");

    fireEvent.pointerMove(cell(target.end_row, target.end_col));
    expect(liveRegion(container)).toHaveTextContent("SHINDONG");
    expect(liveRegion(container)).toHaveTextContent(tPt.lettersCount(8));
  });

  it("says which word was found in the bar, next to the grid highlight", () => {
    const { container } = render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    const grid = screen.getByRole("grid");
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    select(target);

    const region = liveRegion(container);
    expect(region).toHaveTextContent(tPt.foundFeedback("Shindong"));
    expect(region).toHaveTextContent(tPt.progressAnnouncement(1, puzzle.words.length));
    expect(container.querySelector(".game-actions")).toHaveClass("is-correct");
    expect(container.querySelector(".game-actions")).toHaveAttribute("data-feedback", "correct");
    expect(cell(target.start_row, target.start_col)).toHaveAttribute("data-found", "true");
    // The grid is the same node: the verdict lives in the bar, not above it.
    expect(screen.getByRole("grid")).toBe(grid);

    // The next selection replaces the verdict.
    fireEvent.pointerDown(cell(0, 0));
    expect(region).not.toHaveTextContent(tPt.foundFeedback("Shindong"));
    expect(container.querySelector(".game-actions")).not.toHaveClass("is-correct");
  });

  it("announces a word found with the keyboard", () => {
    const { container } = render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    const target = puzzle.words.find((w) => w.start_row === w.end_row) ?? puzzle.words[0]!;
    const grid = screen.getByRole("grid");
    const move = (from: number, to: number, less: string, more: string) => {
      for (let i = from; i < to; i++) fireEvent.keyDown(grid, { key: more });
      for (let i = from; i > to; i--) fireEvent.keyDown(grid, { key: less });
    };

    move(0, target.start_row, "ArrowUp", "ArrowDown");
    move(0, target.start_col, "ArrowLeft", "ArrowRight");
    fireEvent.keyDown(grid, { key: "Enter" });
    move(target.start_row, target.end_row, "ArrowUp", "ArrowDown");
    move(target.start_col, target.end_col, "ArrowLeft", "ArrowRight");
    fireEvent.keyDown(grid, { key: "Enter" });

    const name = target.labels["pt-BR"] || target.canonical_name;
    expect(liveRegion(container)).toHaveTextContent(tPt.foundFeedback(name));
  });

  it("says when a selection is not one of the names, in text and color", () => {
    const { container } = render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    fireEvent.pointerDown(cell(0, 0));
    fireEvent.pointerUp(cell(0, 2));

    const letters = puzzle.grid[0]!.slice(0, 3).join("");
    expect(liveRegion(container)).toHaveTextContent(tPt.missFeedback(letters));
    expect(container.querySelector(".game-actions")).toHaveClass("is-incorrect");
    expect(container.querySelector(".game-actions")).toHaveAttribute("data-feedback", "incorrect");
  });

  it("says when a word was already found", () => {
    const { container } = render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    const target = puzzle.words.find((w) => w.word === "SHINDONG")!;
    select(target);
    select(target);

    expect(liveRegion(container)).toHaveTextContent(tPt.repeatFeedback("Shindong"));
    expect(screen.getByTestId("found-counter")).toHaveTextContent(tPt.progress(1, puzzle.words.length));
  });

  // A piece of a name, a second tap off the line and a miss each get their
  // own text in the live region, in both languages.
  for (const locale of ["pt-BR", "en"] as const) {
    it(`tells apart a piece of a name, a tap off the line and a miss (${locale})`, () => {
      const t = getMessages(locale).wordSearch;
      const { container } = render(<WordSearchGame locale={locale} puzzle={puzzle} />);
      const at = (row: number, col: number) => container.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`)!;
      const tap = (row: number, col: number) => {
        fireEvent.pointerDown(at(row, col));
        fireEvent.pointerUp(at(row, col));
      };
      const region = liveRegion(container);
      const messages = new Set<string>();

      // SHIN: the first four letters of SHINDONG, up column 10.
      tap(7, 10);
      tap(4, 10);
      expect(region).toHaveTextContent(t.partialFeedback("SHIN"));
      messages.add(region.textContent);

      // (0, 0) then (1, 2): not on one line, so (1, 2) becomes the start.
      tap(0, 0);
      tap(1, 2);
      expect(region).toHaveTextContent(t.offLineFeedback("L", puzzle.grid[1]![2]!));
      expect(at(1, 2)).toHaveClass("is-anchor");
      messages.add(region.textContent);

      tap(1, 2);
      tap(0, 1);
      tap(0, 3);
      expect(region).toHaveTextContent(t.missFeedback("HTA"));
      messages.add(region.textContent);

      expect(messages.size).toBe(3);
    });
  }

  it("cancels a start marked by a tap with Esc, with focus outside the grid", () => {
    const { container } = render(<WordSearchGame locale="en" puzzle={puzzle} />);
    const start = container.querySelector<HTMLElement>('[data-row="4"][data-col="4"]')!;
    fireEvent.pointerDown(start);
    fireEvent.pointerUp(start);
    expect(liveRegion(container)).toHaveTextContent(`Start: ${puzzle.grid[4]![4]!}. Select that letter again to cancel.`);

    fireEvent.keyDown(document.body, { key: "Escape" });

    expect(start).not.toHaveClass("is-anchor");
    expect(liveRegion(container)).toHaveTextContent(getMessages("en").wordSearch.cancelFeedback);
  });

  it("cancels a start with Esc while a hidden third-party aria-modal node is in the page", () => {
    const stray = document.createElement("div");
    stray.setAttribute("aria-modal", "true");
    stray.hidden = true;
    document.body.append(stray);
    try {
      const { container } = render(<WordSearchGame locale="en" puzzle={puzzle} />);
      const start = container.querySelector<HTMLElement>('[data-row="4"][data-col="4"]')!;
      fireEvent.pointerDown(start);
      fireEvent.pointerUp(start);
      expect(start).toHaveClass("is-anchor");

      fireEvent.keyDown(document.body, { key: "Escape" });

      expect(start).not.toHaveClass("is-anchor");
    } finally {
      stray.remove();
    }
  });

  it("cancels a start with Esc from the grid once, without a second notice", () => {
    const { container } = render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    const grid = screen.getByRole("grid");
    fireEvent.keyDown(grid, { key: "Enter" });
    expect(cell(0, 0)).toHaveClass("is-anchor");

    fireEvent.keyDown(grid, { key: "Escape" });

    expect(cell(0, 0)).not.toHaveClass("is-anchor");
    expect(liveRegion(container)).toHaveTextContent(tPt.cancelFeedback);
  });
});

describe("WordSearch end of puzzle", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("puts the result in the bar and focuses its title when the puzzle ends in this visit", () => {
    const { container } = render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    findAll();

    const bar = container.querySelector(".game-actions") as HTMLElement;
    const title = within(bar).getByRole("heading", { level: 2, name: "Achou todas!" });
    expect(document.activeElement).toBe(title);
    expect(bar).toHaveClass("is-correct");
    expect(within(bar).getByRole("button", { name: pt.copyResult })).toBeInTheDocument();
    expect(within(bar).getByRole("button", { name: pt.showSource })).toBeInTheDocument();
    expect(bar.querySelector(".word-search-progress")).toBeNull();
    expect(screen.queryByRole("button", { name: tPt.showWords })).not.toBeInTheDocument();
    // No dialog: the result is part of the page.
    expect(container.querySelector("[role='dialog']")).toBeNull();
  });

  it("ends with partial finds on give-up and lists every word with its sources", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    const found = puzzle.words[0]!;
    select(found);

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desistir" }));

    expect(screen.getByRole("heading", { level: 2, name: "Veja onde estavam" })).toHaveAttribute("data-feedback", "result");
    expect(screen.queryByTestId("found-counter")).not.toBeInTheDocument();
    // Give-up reveals every word in the list, found or not.
    for (const word of puzzle.words) {
      expect(screen.getAllByText(word.labels["pt-BR"]).length).toBeGreaterThan(0);
    }
    // Unfound words are marked inside the grid, apart from found cells.
    const revealed = document.querySelectorAll(".word-search-cell.is-revealed:not(.is-found)");
    expect(revealed.length).toBeGreaterThan(0);
    expect(document.querySelector('[data-row="5"][data-col="11"]')).toHaveClass("is-revealed");
    expect(document.querySelector('[data-row="5"][data-col="11"]')).toHaveAccessibleName(/revelada/i);
    // A partial board is not a win in the player stats.
    expect(loadPlayerStats().games["word-search"]?.won ?? 0).toBe(0);
    fireEvent.click(screen.getByRole("button", { name: pt.showSource }));
    const panel = document.querySelector<HTMLElement>(".word-search-source")!;
    for (const word of puzzle.words) {
      expect(within(panel).getByRole("heading", { level: 3, name: word.labels["pt-BR"] })).toBeInTheDocument();
      const hrefs = within(panel).getAllByRole("link").map((a) => a.getAttribute("href"));
      expect(hrefs).toContain(`https://www.wikidata.org/wiki/${word.id}`);
      for (const evidence of word.evidence) expect(hrefs).toContain(evidence.source_url);
    }
  });

  it("names the project of a source URL it does not link", () => {
    const [first, ...rest] = puzzle.words;
    const unsafe = "https://user:secret@en.wikipedia.org/w/index.php?curid=14223397&oldid=1329470742";
    const words = [{ ...first!, evidence: first!.evidence.map((e) => ({ ...e, source_url: unsafe })) }, ...rest];
    render(<WordSearchGame locale="pt-BR" puzzle={{ ...puzzle, words }} />);
    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desistir" }));
    fireEvent.click(screen.getByRole("button", { name: pt.showSource }));
    const panel = document.querySelector<HTMLElement>(".word-search-source")!;
    const citation = within(panel).getAllByText(/^Wikipédia, no resumo do artigo\.$/)[0]!;
    expect(citation.querySelector("a")).toBeNull();
    expect(panel.textContent).not.toContain("secret");
  });

  it("asks for confirmation before giving up and keeps the board on cancel or Escape", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    expect(screen.getByRole("dialog", { name: "Desistir da partida?" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Veja onde estavam" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Desistir da partida?" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desistir" })).toBeInTheDocument();
    expect(screen.getByTestId("found-counter")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Desistir da partida?" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desistir" })).toBeInTheDocument();
  });

  it("leaves the start marked when Esc closes the give-up dialog", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    fireEvent.pointerDown(cell(4, 4));
    fireEvent.pointerUp(cell(4, 4));
    expect(cell(4, 4)).toHaveClass("is-anchor");

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    const dialog = screen.getByRole("dialog", { name: "Desistir da partida?" });
    fireEvent.keyDown(within(dialog).getByRole("button", { name: "Cancelar" }), { key: "Escape" });

    expect(screen.queryByRole("dialog", { name: "Desistir da partida?" })).not.toBeInTheDocument();
    expect(cell(4, 4)).toHaveClass("is-anchor");
  });

  it("shows English give-up confirmation copy on word search", () => {
    render(<WordSearchGame locale="en" puzzle={puzzle} />);
    fireEvent.click(screen.getByRole("button", { name: "Give up" }));
    expect(screen.getByRole("dialog", { name: "Give up this game?" })).toBeInTheDocument();
    expect(screen.getByText("You will lose your progress in this game.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Give up" })).toBeInTheDocument();
  });

  it("restores a finished puzzle without moving focus", () => {
    storeFinished();
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);

    expect(screen.getByRole("heading", { level: 2, name: "Achou todas!" })).toBeInTheDocument();
    expect(screen.getByText(tPt.resultSummary(puzzle.words.length, "02:05"))).toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);
  });

  it("restores a puzzle in progress without moving focus", () => {
    localStorage.setItem(
      `kpop-word-search-${puzzle.puzzle_id}`,
      JSON.stringify({ foundWordIds: [puzzle.words[0]!.id], elapsedSeconds: 10, status: "in_progress", easyMode: false }),
    );
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);

    expect(screen.getByTestId("found-counter")).toHaveTextContent(tPt.progress(1, puzzle.words.length));
    expect(document.activeElement).toBe(document.body);
  });

  it("does not count a restored puzzle whose finish was already recorded", () => {
    markGameMatchRecorded("word-search", `word-search-${puzzle.puzzle_id}`);
    storeFinished();
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);

    expect(screen.getByRole("heading", { level: 2, name: "Achou todas!" })).toBeInTheDocument();
    expect(loadPlayerStats().games["word-search"]?.played ?? 0).toBe(0);
  });

  it("counts a puzzle finished in this visit once", () => {
    const { unmount } = render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    findAll();
    expect(loadPlayerStats().games["word-search"]?.played).toBe(1);

    unmount();
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    expect(loadPlayerStats().games["word-search"]?.played).toBe(1);
  });

  it("shows every word's Wikidata item and cited revision behind Ver fonte", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    findAll();
    const toggle = screen.getByRole("button", { name: pt.showSource });
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(panel).not.toBeVisible();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveTextContent(pt.hideSource);
    expect(panel).toBeVisible();
    for (const word of puzzle.words) {
      expect(within(panel).getByRole("heading", { level: 3, name: word.labels["pt-BR"] })).toBeInTheDocument();
      const hrefs = within(panel).getAllByRole("link").map((a) => a.getAttribute("href"));
      expect(hrefs).toContain(`https://www.wikidata.org/wiki/${word.id}`);
      for (const evidence of word.evidence) expect(hrefs).toContain(evidence.source_url);
    }

    fireEvent.click(toggle);
    expect(panel).not.toBeVisible();
  });

  it("shows each word's clue and every location in the source, in words, behind Ver fonte", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    findAll();
    fireEvent.click(screen.getByRole("button", { name: pt.showSource }));
    const panel = document.querySelector<HTMLElement>(".word-search-source")!;

    for (const word of puzzle.words) {
      const title = within(panel).getByRole("heading", { level: 3, name: word.labels["pt-BR"] });
      const block = title.closest<HTMLElement>(".word-search-source-word")!;
      expect(block.querySelector(".word-search-source-clue")).toHaveTextContent(
        `${tPt.evidenceClue} ${word.clue!["pt-BR"]}`,
      );
      // The clue comes before the source lines.
      const clue = block.querySelector(".word-search-source-clue")!;
      expect(clue.compareDocumentPosition(block.querySelector("ul")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      // Each location reads as a place in the page; the revision id stays on
      // the link title and the raw locator on data-locator, never as text.
      for (const evidence of word.evidence) {
        const link = [...block.querySelectorAll("a")].find(
          (a) => a.getAttribute("title") === String(evidence.revision_id),
        );
        expect(link).toHaveAttribute("href", evidence.source_url);
        expect(link?.closest(".source-citation")).toHaveAttribute("data-locator", evidence.locator);
        expect(block.textContent).not.toContain(evidence.locator);
      }
    }
  });

  it("labels the clue and the location in English", () => {
    render(<WordSearchGame locale="en" puzzle={puzzle} />);
    const en = getMessages("en");
    for (const w of puzzle.words) {
      fireEvent.pointerDown(screen.getByLabelText(new RegExp(`^Row ${w.start_row + 1}, column ${w.start_col + 1},`)));
      fireEvent.pointerUp(screen.getByLabelText(new RegExp(`^Row ${w.end_row + 1}, column ${w.end_col + 1},`)));
    }
    fireEvent.click(screen.getByRole("button", { name: en.viewSource }));
    const panel = document.querySelector<HTMLElement>(".word-search-source")!;
    const word = puzzle.words[0]!;
    expect(panel).toHaveTextContent(`Clue: ${word.clue!.en}`);
    expect(panel).toHaveTextContent(/in the /);
    expect(panel).toHaveTextContent(/revision\s+\d/);
    expect(panel.textContent).not.toContain(word.evidence[0]!.locator);
  });

  it("describes the result title with the summary", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    findAll();
    const title = screen.getByRole("heading", { level: 2, name: "Achou todas!" });
    const summary = document.getElementById(title.getAttribute("aria-describedby")!)!;
    expect(summary).toHaveClass("word-search-result-summary");
    expect(title).toHaveAccessibleDescription(summary.textContent);
  });
});

describe("wordSources", () => {
  const base = puzzle.words[0]!.evidence[0]!;
  const withEvidence = (evidence: WordSearchWord["evidence"]): WordSearchPuzzle => ({
    ...puzzle,
    words: [{ ...puzzle.words[0]!, evidence }],
  });

  it("keeps one line per revision and location, dropping exact repeats", () => {
    const other = { ...base, locator: `${base.locator}-other`, fact_base_id: "other" };
    const lines = wordSources(withEvidence([base, { ...base, fact_base_id: "copy" }, other]), puzzle.words[0]!.id);
    expect(lines.map((line) => line.locator)).toEqual([base.locator, other.locator]);
    expect(lines.every((line) => line.revision === base.revision_id && line.url === base.source_url)).toBe(true);
    expect(lines[0]!.project).toBe("Wikipedia");
  });

  it("names Wikidata revisions as Wikidata", () => {
    const wikidata = {
      ...base,
      source_url: "https://www.wikidata.org/w/index.php?title=Q1&oldid=5",
      revision_id: 5,
      locator: "wikidata:Q1:P527",
    };
    const [line] = wordSources(withEvidence([wikidata]), puzzle.words[0]!.id);
    expect(line).toMatchObject({ project: "Wikidata", revision: 5, locator: "wikidata:Q1:P527" });
  });
});

describe("WordSearch share", () => {
  const original = {
    share: Object.getOwnPropertyDescriptor(navigator, "share"),
    clipboard: Object.getOwnPropertyDescriptor(navigator, "clipboard"),
  };

  function setNavigator(key: "share" | "clipboard", value: unknown) {
    Object.defineProperty(navigator, key, { configurable: true, value });
  }

  async function finishAndShare() {
    storeFinished();
    const view = render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    await act(async () => {
      fireEvent.click(screen.getByTestId("end-actions-share"));
    });
    return view;
  }

  const shareText = () => generateWordSearchShareSummary(puzzle, puzzle.words.length, puzzle.words.length, 125, "pt-BR");

  beforeEach(() => {
    localStorage.clear();
    setNavigator("share", undefined);
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
    for (const key of ["share", "clipboard"] as const) {
      const descriptor = original[key];
      if (descriptor) Object.defineProperty(navigator, key, descriptor);
      else Reflect.deleteProperty(navigator, key);
    }
  });

  it("copies the result and announces it again on a second copy", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    const { container } = await finishAndShare();

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(shareText()));
    const region = liveRegion(container);
    await waitFor(() => expect(region).toHaveTextContent(pt.copiedToClipboard));
    expect(screen.getByRole("button", { name: pt.copiedToClipboard })).toBeInTheDocument();
    expect(container.querySelector("textarea")).toBeNull();

    const first = region.querySelector("p");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: pt.copiedToClipboard }));
    });
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    await waitFor(() => {
      const second = region.querySelector("p");
      expect(second).toHaveTextContent(pt.copiedToClipboard);
      expect(second).not.toBe(first);
    });
  });

  it("uses the share sheet first and does not copy", async () => {
    const share = vi.fn<Navigator["share"]>().mockResolvedValue(undefined);
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("share", share);
    setNavigator("clipboard", { writeText });
    await finishAndShare();

    expect(share).toHaveBeenCalledWith({ text: shareText() });
    expect(writeText).not.toHaveBeenCalled();
  });

  it("treats a closed share sheet as no error", async () => {
    const share = vi.fn<Navigator["share"]>().mockRejectedValue(Object.assign(new Error("closed"), { name: "AbortError" }));
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("share", share);
    setNavigator("clipboard", { writeText });
    const { container } = await finishAndShare();

    expect(writeText).not.toHaveBeenCalled();
    expect(container.querySelector("textarea")).toBeNull();
    expect(liveRegion(container)).toBeEmptyDOMElement();
  });

  it("falls back to the clipboard when the share sheet fails", async () => {
    setNavigator("share", vi.fn().mockRejectedValue(Object.assign(new Error("no"), { name: "NotAllowedError" })));
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    const { container } = await finishAndShare();

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(shareText()));
    await waitFor(() => expect(liveRegion(container)).toHaveTextContent(pt.copiedToClipboard));
  });

  it("shows the text to copy by hand and says so when the clipboard refuses", async () => {
    setNavigator("clipboard", { writeText: vi.fn<Clipboard["writeText"]>().mockRejectedValue(new Error("denied")) });
    const { container } = await finishAndShare();

    expect(liveRegion(container)).toHaveTextContent(pt.shareFailed);
    const field = screen.getByRole("textbox", { name: pt.shareTextLabel });
    expect(field).toHaveAttribute("readonly");
    expect((field as HTMLTextAreaElement).value).toBe(shareText());
    expect(field).toHaveAccessibleDescription(pt.shareFailed);
  });

  it("shows the text to copy by hand when there is no clipboard", async () => {
    setNavigator("clipboard", undefined);
    const { container } = await finishAndShare();

    expect(liveRegion(container)).toHaveTextContent(pt.shareFailed);
    expect(screen.getByRole("textbox", { name: pt.shareTextLabel })).toBeInTheDocument();
  });

  it("stops the Copied timer when the result goes away", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      setNavigator("clipboard", { writeText: vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined) });
      const { unmount } = await finishAndShare();
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("WordSearch word list", () => {
  afterEach(() => localStorage.clear());

  it("lists every word in the tab-free list, none of them hidden behind a scroll", () => {
    render(<WordSearchGame locale="pt-BR" puzzle={puzzle} />);
    const list = screen.getByRole("list", { name: tPt.wordsHeading });
    expect(list).not.toHaveAttribute("tabindex");
    expect(within(list).getAllByRole("listitem")).toHaveLength(puzzle.words.length);
  });
});

describe("WordSearchGame display names", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
    cleanup();
  });

  // A published word search names a word with the same text in both languages.
  // The grid keeps its letters here, so the words stay findable; the browser
  // check uses an artifact whose grid spells the long names.
  function withLabels(labels: string[], canonical: Record<number, string> = {}): WordSearchPuzzle {
    return {
      ...puzzle,
      words: puzzle.words.map((word, index) => {
        const label = labels[index];
        if (!label) return word;
        return {
          ...word,
          canonical_name: canonical[index] ?? word.canonical_name,
          labels: { "pt-BR": label, en: label },
        };
      }),
    };
  }

  // Easy mode lists every name, so the chips show what the labels resolve to.
  function renderEasy(locale: "pt-BR" | "en", puzzleUnderTest: WordSearchPuzzle) {
    localStorage.setItem(
      `kpop-word-search-${puzzleUnderTest.puzzle_id}`,
      JSON.stringify({ foundWordIds: [], elapsedSeconds: 5, status: "in_progress", easyMode: true }),
    );
    return render(<WordSearchGame locale={locale} puzzle={puzzleUnderTest} />);
  }

  function chipName(puzzleUnderTest: WordSearchPuzzle, index: number): string {
    const id = puzzleUnderTest.words[index]!.id;
    return document.querySelector(`[data-word-id="${id}"] .text-pending, [data-word-id="${id}"] .text-found`)?.textContent ?? "";
  }

  it("keeps the note of two words that would read the same once cleaned", () => {
    const homonyms = withLabels(["Tempest (group)", "Tempest (band)"]);
    const { container } = renderEasy("pt-BR", homonyms);

    expect(chipName(homonyms, 0)).toBe("Tempest (group)");
    expect(chipName(homonyms, 1)).toBe("Tempest (band)");

    select(homonyms.words[0]!);
    expect(liveRegion(container)).toHaveTextContent(tPt.foundFeedback("Tempest (group)"));
    select(homonyms.words[0]!);
    expect(liveRegion(container)).toHaveTextContent(tPt.repeatFeedback("Tempest (group)"));
  });

  it("keeps the note of a word whose cleaned form is another word's whole name", () => {
    const bare = withLabels(["Tempest (group)", "Tempest"]);
    renderEasy("pt-BR", bare);

    expect(chipName(bare, 0)).toBe("Tempest (group)");
    expect(chipName(bare, 1)).toBe("Tempest");
  });

  it("drops the note of a word that no other word shares, and keeps the published case", () => {
    const unique = withLabels(["Uniq (band)", "Luv (group)"], { 1: "LUV" });
    renderEasy("pt-BR", unique);

    expect(chipName(unique, 0)).toBe("Uniq");
    expect(chipName(unique, 1)).toBe("Luv");
    // Identity does not follow the label.
    expect(unique.words[0]!.id).toBe(puzzle.words[0]!.id);
  });

  it("applies the same rule in the revealed sources and in English", () => {
    const homonyms = withLabels(["Tempest (group)", "Tempest (band)", "Uniq (band)"]);
    renderEasy("en", homonyms);
    const en = getMessages("en");

    expect(chipName(homonyms, 0)).toBe("Tempest (group)");
    expect(chipName(homonyms, 1)).toBe("Tempest (band)");
    expect(chipName(homonyms, 2)).toBe("Uniq");

    fireEvent.click(screen.getByRole("button", { name: en.giveUp }));
    fireEvent.click(screen.getByRole("button", { name: en.giveUpConfirmAction }));
    fireEvent.click(screen.getByRole("button", { name: en.viewSource }));
    const panel = document.querySelector<HTMLElement>(".word-search-source")!;
    const titles = within(panel).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(titles.slice(0, 3)).toEqual(["Tempest (group)", "Tempest (band)", "Uniq"]);
  });
});

describe("WordSearch board from an earlier day", () => {
  beforeEach(() => {
    localStorage.clear();
    serveDailyBoard(puzzle);
  });

  afterEach(() => {
    resetStaleDaily();
    vi.restoreAllMocks();
  });

  async function playLoadedBoard() {
    render(<WordSearchGame locale="pt-BR" />);
    await screen.findByTestId("found-counter");
    findAll();
  }

  it("shows the board's date and counts no daily match when today's is not out", async () => {
    onDay(dayAfter(puzzle.reference_date));
    const daily = trackDailyParam();
    await playLoadedBoard();

    expect(screen.getByTestId("stale-daily-notice")).toHaveTextContent(
      pt.staleDaily(formatCalendarDate(puzzle.reference_date, "pt-BR")),
    );
    expect(loadPlayerStats().games["word-search"]?.played ?? 0).toBe(0);
    await vi.waitFor(() => expect(daily()).toEqual(["no", "no"]));
  });

  it("keeps today's board as the daily challenge", async () => {
    onDay(puzzle.reference_date);
    const daily = trackDailyParam();
    await playLoadedBoard();

    expect(screen.queryByTestId("stale-daily-notice")).toBeNull();
    expect(loadPlayerStats().games["word-search"]?.played).toBe(1);
    await vi.waitFor(() => expect(daily()).toEqual(["yes", "yes"]));
  });
});
