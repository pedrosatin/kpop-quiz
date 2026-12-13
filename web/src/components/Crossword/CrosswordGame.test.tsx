import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import dailyBoardJson from "../../tests/fixtures/crossword-daily-board.json";
import { entryCellKeys, validateCrosswordDaily, type CrosswordPuzzle } from "../../data/crossword";
import { dailyReferenceDate } from "../../data/daily-artifact";
import { getMessages } from "../../i18n/catalog";
import * as analytics from "../../lib/game-analytics";
import { loadPlayerStats } from "../../lib/player-stats";
import { RESULT_GUARD_MS } from "../Results/use-result-action-guard";
import { CrosswordGame } from "./CrosswordGame";
import { generateCrosswordShareText } from "./CrosswordResult";
import { crosswordStorageKey } from "./crossword-save";
import { useCrosswordGame } from "./useCrosswordGame";
import { buildCrosswordDaily, buildCrosswordOmissionRecord, buildOmittedCrosswordDaily } from "../../test/crossword-daily-fixture";

// A published daily board (≥4 words), sealed as today's crossword-daily-v1 envelope.
const today = dailyReferenceDate();
const daily = await buildCrosswordDaily(dailyBoardJson as unknown as CrosswordPuzzle, today);
const validated = await validateCrosswordDaily(daily);
if (validated.status !== "ready") throw new Error("fixture must be ready");
const puzzle = validated.puzzle;
const pt = getMessages("pt-BR");
const en = getMessages("en");
const STORAGE_KEY = crosswordStorageKey(puzzle);

let clock = 1000;

/**
 * Serves payload as data/crossword.daily.json; data/next/ answers next (404
 * by default). Today's publication record answers record from data/next/,
 * where the runner publishes the day ahead, and 404 elsewhere.
 */
function serve(payload: unknown = daily, next: unknown = null, record: unknown = null) {
  vi.stubGlobal("fetch", vi.fn().mockImplementation((url: string) => {
    const path = String(url);
    const body = path.includes("crossword-publication.")
      ? (path.includes("/next/") ? record : null)
      : path.includes("/next/") ? next : payload;
    return Promise.resolve(body === null ? new Response("", { status: 404 }) : new Response(JSON.stringify(body)));
  }));
}

async function renderGame(locale: "pt-BR" | "en" = "pt-BR") {
  render(<CrosswordGame locale={locale} />);
  await screen.findByTestId("game-board");
}

function cellInput(row: number, col: number): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("textbox", { name: new RegExp(`^(Linha|Row) ${row + 1}, (coluna|column) ${col + 1}\\.`) });
}

function typeEntry(index: number, text?: string) {
  const entry = puzzle.entries[index]!;
  const direction = entry.direction === "across" ? `(${pt.crosswordAcross}|${en.crosswordAcross})` : `(${pt.crosswordDown}|${en.crosswordDown})`;
  const label = `${entry.number} ${direction}:`;
  fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${label}`) }));
  const first = cellInput(entry.row, entry.col);
  fireEvent.input(first, { target: { value: text ?? entry.answer } });
}

function solveAll() {
  puzzle.entries.forEach((_, i) => typeEntry(i));
}

async function pressAfterGuard(name: string) {
  clock += RESULT_GUARD_MS + 1;
  fireEvent.click(screen.getByRole("button", { name }));
  await act(async () => {});
}

describe("CrosswordGame", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(performance, "now").mockImplementation(() => clock);
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders one input per square, the clues and the action bar", async () => {
    serve();
    await renderGame();
    expect(screen.getAllByRole("textbox")).toHaveLength(puzzle.cells.length);
    expect(screen.getAllByRole("button", { name: /^\d (Horizontal|Vertical):/ })).toHaveLength(puzzle.entries.length);
    expect(screen.getByRole("status")).toHaveTextContent(pt.crosswordHint);
    expect(document.querySelector(".game-actions")).not.toBeNull();
  });

  it("types a word across its squares and normalizes accents and case", async () => {
    serve();
    await renderGame();
    const index = puzzle.entries.findIndex((e) => e.answer === "UNIT");
    expect(index).toBeGreaterThanOrEqual(0);
    typeEntry(index, "únit");
    const entry = puzzle.entries[index]!;
    entryCellKeys(entry).forEach((key, i) => {
      const [r, c] = key.split(":").map(Number) as [number, number];
      expect(cellInput(r, c).value).toBe(entry.answer[i]);
    });
  });

  it("marks the first empty square of the active clue on open and moves the mark as the word fills", async () => {
    serve();
    await renderGame();
    const first = puzzle.entries[0]!;
    const keys = entryCellKeys(first);
    const marked = () => Array.from(document.querySelectorAll(".crossword-cell.is-next"));
    expect(marked()).toHaveLength(1);
    expect(marked()[0]).toBe(cellInput(first.row, first.col).closest("label"));

    fireEvent.input(cellInput(first.row, first.col), { target: { value: first.answer.slice(0, 1) } });
    const [row, col] = keys[1]!.split(":").map(Number) as [number, number];
    expect(marked()).toHaveLength(1);
    expect(marked()[0]).toBe(cellInput(row, col).closest("label"));
  });

  it("keeps the round open on a wrong check and announces it", async () => {
    serve();
    await renderGame();
    fireEvent.click(screen.getByRole("button", { name: pt.crosswordCheck }));
    expect(screen.getByRole("status")).toHaveTextContent(pt.crosswordWrong(puzzle.cells.length));
    expect(document.querySelector(".game-actions.is-incorrect")).toHaveAttribute("data-feedback", "incorrect");
    expect(screen.queryByTestId("game-result")).toBeNull();
    expect(loadPlayerStats().games.crossword.played).toBe(0);
  });

  it("marks the wrong and empty squares on a wrong check and keeps focus and the clue", async () => {
    serve();
    await renderGame();
    // BLACKSWAN across with a wrong second letter, cursor on the third square.
    const across = puzzle.entries.findIndex((e) => e.answer === "BLACKSWAN");
    expect(across).toBeGreaterThanOrEqual(0);
    typeEntry(across, "bxs");
    const entry = puzzle.entries[across]!;
    const third = cellInput(entry.row, entry.col + 2);
    third.focus();
    const clue = screen.getByTestId("crossword-active-clue").textContent;
    const checkButton = screen.getByRole("button", { name: pt.crosswordCheck });
    checkButton.focus();
    fireEvent.click(checkButton);
    await act(async () => {});
    const marked = screen.getAllByRole("textbox").filter((input) => input.getAttribute("aria-invalid") === "true");
    // First letter B is correct; every other square on the board is wrong or empty.
    expect(marked).toHaveLength(puzzle.cells.length - 1);
    expect(cellInput(entry.row, entry.col + 1)).toHaveAttribute("aria-invalid", "true");
    expect(cellInput(entry.row, entry.col)).not.toHaveAttribute("aria-invalid");
    expect(screen.getByRole("status")).toHaveTextContent(pt.crosswordWrong(puzzle.cells.length - 1));
    expect(third).toHaveFocus();
    expect(screen.getByTestId("crossword-active-clue").textContent).toBe(clue);

    // Fixing a square removes its mark; the others stay until the next check.
    fireEvent.input(cellInput(entry.row, entry.col + 1), { target: { value: "l" } });
    expect(cellInput(entry.row, entry.col + 1)).not.toHaveAttribute("aria-invalid");
    expect(cellInput(entry.row, entry.col + 2)).toHaveAttribute("aria-invalid", "true");
  });

  it("focuses the square back only after it is marked", async () => {
    serve();
    await renderGame();
    const across = puzzle.entries.findIndex((e) => e.answer === "BLACKSWAN");
    typeEntry(across, "bxs");
    const entry = puzzle.entries[across]!;
    const x = cellInput(entry.row, entry.col + 1);
    x.focus();
    let invalidOnFocus: string | null = "unset";
    x.addEventListener("focus", () => { invalidOnFocus = x.getAttribute("aria-invalid"); });
    const checkButton = screen.getByRole("button", { name: pt.crosswordCheck });
    checkButton.focus();
    fireEvent.click(checkButton);
    await act(async () => {});
    expect(x).toHaveFocus();
    expect(invalidOnFocus).toBe("true");
  });

  it("keeps focus on the button when a restored round is checked before touching the grid", async () => {
    const entry = puzzle.entries.find((e) => e.answer === "BLACKSWAN")!;
    const key = `${entry.row}:${entry.col}`;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ values: { [key]: "B" }, status: "playing", checks: 0 }));
    serve();
    await renderGame();
    const checkButton = screen.getByRole("button", { name: pt.crosswordCheck });
    checkButton.focus();
    fireEvent.click(checkButton);
    await act(async () => {});
    expect(screen.getByRole("status")).toHaveTextContent(pt.crosswordWrong(puzzle.cells.length - 1));
    expect(checkButton).toHaveFocus();
    expect(cellInput(entry.row, entry.col)).not.toHaveFocus();
  });

  it("records the board's date, whatever the visitor's time zone", async () => {
    const zone = process.env.TZ;
    process.env.TZ = "Asia/Tokyo";
    vi.useFakeTimers({ toFake: ["Date"] });
    // 17:00 in Sao Paulo, already the next day in Tokyo.
    vi.setSystemTime(new Date(`${today}T20:00:00Z`));
    try {
      serve();
      await renderGame();
      solveAll();
      fireEvent.click(screen.getByRole("button", { name: pt.crosswordCheck }));
      await act(async () => {});
      expect(loadPlayerStats().games.crossword.lastPlayedDate).toBe(puzzle.reference_date);
    } finally {
      vi.useRealTimers();
      if (zone === undefined) delete process.env.TZ;
      else process.env.TZ = zone;
    }
  });

  it("solves the board, records one win and focuses the result title", async () => {
    serve();
    await renderGame();
    solveAll();
    fireEvent.click(screen.getByRole("button", { name: pt.crosswordCheck }));
    await act(async () => {});
    expect(screen.getByRole("heading", { level: 2, name: "Preencheu tudo!" })).toBe(document.activeElement);
    expect(screen.getByText(pt.crosswordSummaryWon(1))).toBeInTheDocument();
    expect(screen.queryAllByRole("textbox", { hidden: false }).every((i) => (i as HTMLInputElement).disabled)).toBe(true);
    const stats = loadPlayerStats().games.crossword;
    expect(stats.played).toBe(1);
    expect(stats.won).toBe(1);
    expect(stats.lastPlayedDate).toBe(puzzle.reference_date);

    // A reload of the finished round restores it without counting it again.
    cleanup();
    await renderGame();
    expect(screen.getByRole("heading", { level: 2, name: "Preencheu tudo!" })).not.toHaveAttribute("data-feedback");
    expect(document.activeElement).toBe(document.body);
    expect(loadPlayerStats().games.crossword.played).toBe(1);
  });

  it("counts a reveal as played without a win and keeps the words that were right", async () => {
    serve();
    await renderGame();
    typeEntry(0);
    fireEvent.click(screen.getByRole("button", { name: pt.crosswordReveal }));
    fireEvent.click(screen.getByRole("button", { name: pt.revealConfirmAction }));
    await act(async () => {});
    expect(screen.getByRole("heading", { level: 2, name: "Confira as palavras" })).toBeInTheDocument();
    expect(screen.getByText(pt.crosswordSummaryRevealed(1, puzzle.entries.length))).toBeInTheDocument();
    for (const cell of puzzle.cells) expect(cellInput(cell.row, cell.col).value).toBe(cell.answer);
    const stats = loadPlayerStats().games.crossword;
    expect(stats.played).toBe(1);
    expect(stats.won).toBe(0);
  });

  it("asks for confirmation before revealing and keeps the board on cancel or Escape", async () => {
    serve();
    await renderGame();
    typeEntry(0);
    fireEvent.click(screen.getByRole("button", { name: pt.crosswordReveal }));
    expect(screen.getByRole("dialog", { name: pt.revealConfirmTitle })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: "Confira as palavras" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: pt.cancel }));
    expect(screen.queryByRole("dialog", { name: pt.revealConfirmTitle })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: pt.crosswordReveal })).toBeInTheDocument();
    expect(cellInput(puzzle.entries[0]!.row, puzzle.entries[0]!.col).value).toBe(puzzle.entries[0]!.answer[0]);

    fireEvent.click(screen.getByRole("button", { name: pt.crosswordReveal }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: pt.revealConfirmTitle })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: pt.crosswordReveal })).toBeInTheDocument();
  });

  it("shows English reveal confirmation copy on crossword", async () => {
    serve();
    await renderGame("en");
    fireEvent.click(screen.getByRole("button", { name: en.crosswordReveal }));
    expect(screen.getByRole("dialog", { name: en.revealConfirmTitle })).toBeInTheDocument();
    expect(screen.getByText(en.revealConfirmBody)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: en.cancel }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: en.crosswordReveal })).toBeInTheDocument();
  });

  it("resumes letters from localStorage under the board hash", async () => {
    serve();
    await renderGame();
    typeEntry(0);
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.status).toBe("playing");
    expect(Object.values(saved.values).join("")).toBe(puzzle.entries[0]!.answer);
    cleanup();
    await renderGame();
    expect(cellInput(puzzle.entries[0]!.row, puzzle.entries[0]!.col).value).toBe(puzzle.entries[0]!.answer[0]);
  });

  it("drops an edited save and the saves of other boards", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ values: { "9:9": "A" }, status: "playing", checks: 0 }));
    localStorage.setItem(`kpop-crossword-${"0".repeat(64)}`, "{}");
    serve();
    await renderGame();
    expect(screen.getAllByRole("textbox").every((i) => (i as HTMLInputElement).value === "")).toBe(true);
    expect(localStorage.getItem(`kpop-crossword-${"0".repeat(64)}`)).toBeNull();
  });

  it("reports revealing the board as a give-up", async () => {
    const gtag = vi.fn<NonNullable<Window["gtag"]>>();
    vi.stubGlobal("gtag", gtag);
    analytics.setGameAnalyticsConsent("G-TEST", true);
    const { result } = renderHook(() => useCrosswordGame(puzzle, "en"));
    await act(() => result.current.reveal());
    expect(gtag.mock.calls.map((call) => call[1])).toEqual(["game_start", "game_complete"]);
    expect(gtag.mock.calls[1]![2]).toMatchObject({ daily: "yes", outcome: "give_up" });
    analytics.setGameAnalyticsConsent("", false);
  });

  it("does not trust a saved win the letters do not solve", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ values: {}, status: "won", checks: 1 }));
    serve();
    await renderGame();
    expect(screen.queryByTestId("game-result")).toBeNull();
  });

  it("sends game_start once and game_complete on the finish of this visit, with consent", async () => {
    const gtag = vi.fn<NonNullable<Window["gtag"]>>();
    vi.stubGlobal("gtag", gtag);
    analytics.setGameAnalyticsConsent("G-TEST", true);
    serve();
    await renderGame("en");
    solveAll();
    fireEvent.click(screen.getByRole("button", { name: en.crosswordCheck }));
    await act(async () => {});
    expect(gtag.mock.calls.map((call) => call[1])).toEqual(["game_start", "game_complete"]);
    expect(gtag.mock.calls[0]![2]).toMatchObject({ game: "crossword", locale: "en", daily: "yes" });
    expect(gtag.mock.calls[1]![2]).toMatchObject({
      game: "crossword", locale: "en", daily: "yes", outcome: "win", days_since_last: "first", streak_bucket: "1",
    });

    // A restored finished round replays nothing.
    cleanup();
    await renderGame("en");
    expect(gtag).toHaveBeenCalledTimes(2);
    analytics.setGameAnalyticsConsent("", false);
  });

  it("shares a spoiler-free text with the board's date and falls back to a text field", async () => {
    serve();
    await renderGame();
    solveAll();
    fireEvent.click(screen.getByRole("button", { name: pt.crosswordCheck }));
    await act(async () => {});
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    await pressAfterGuard(pt.copyResult);
    const field = screen.getByRole<HTMLTextAreaElement>("textbox", { name: pt.shareTextLabel });
    expect(field.value).toMatch(/^K-pop Quiz #\d+ · Cruzadinha\n/);
    expect(field.value).toContain("?s=crossword");
    expect(field.value).not.toContain("utm_");
    for (const entry of puzzle.entries) expect(field.value).not.toContain(entry.answer);
  });

  it("builds one square per word, green only for the words that were right", () => {
    const values: Record<string, string> = {};
    entryCellKeys(puzzle.entries[0]!).forEach((key, i) => (values[key] = puzzle.entries[0]!.answer[i]!));
    const text = generateCrosswordShareText(puzzle, values, "revealed", 0, en, "en");
    const squares = text.split("\n")[2]!;
    expect([...squares]).toEqual(["🟩", ...Array(puzzle.entries.length - 1).fill("⬜")]);
    expect(text).toContain(en.crosswordSummaryRevealed(1, puzzle.entries.length));
  });

  it("opens the cited sources from the result", async () => {
    serve();
    await renderGame();
    fireEvent.click(screen.getByRole("button", { name: pt.crosswordReveal }));
    fireEvent.click(screen.getByRole("button", { name: pt.revealConfirmAction }));
    await act(async () => {});
    const toggle = screen.getByRole("button", { name: pt.showSource });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: pt.hideSource })).toHaveAttribute("aria-expanded", "true");
    const sources = puzzle.entries.flatMap((e) => e.sources);
    expect(document.querySelectorAll('.crossword-source a[href*="oldid="]')).toHaveLength(sources.length);
  });

  it("offers a retry for a missing board and rejects a tampered one", async () => {
    let phase = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/next/") || phase === 0) return Promise.resolve(new Response("", { status: 404 }));
        if (phase === 1) return Promise.resolve(new Response(JSON.stringify({ ...daily, attempts: 2 })));
        return Promise.resolve(new Response(JSON.stringify(daily)));
      }),
    );
    render(<CrosswordGame locale="pt-BR" />);
    expect(await screen.findByText(pt.crosswordArtifactMissing)).toBeInTheDocument();
    expect(screen.getByTestId("game-missing")).toHaveAttribute("data-error-kind", "missing");
    phase = 1;
    fireEvent.click(screen.getByTestId("game-retry"));
    expect(await screen.findByText(pt.loadError)).toBeInTheDocument();
    // The boot smoke accepts an empty day but must still fail on this kind.
    expect(screen.getByTestId("game-missing")).toHaveAttribute("data-error-kind", "invalid");
    phase = 2;
    fireEvent.click(screen.getByTestId("game-retry"));
    expect(await screen.findByTestId("game-board")).toBeInTheDocument();
  });

  it("says there is no crossword today when the day was published as omitted", async () => {
    // Yesterday's board is still in data/, but it never stands for today.
    const yesterday = await buildCrosswordDaily(puzzle, "2000-01-01");
    serve(yesterday, await buildOmittedCrosswordDaily(today));
    render(<CrosswordGame locale="en" />);
    expect(await screen.findByText(en.crosswordOmitted)).toBeInTheDocument();
    expect(screen.getByTestId("game-missing")).toHaveAttribute("data-error-kind", "omitted");
    expect(screen.queryByTestId("game-board")).not.toBeInTheDocument();
  });

  it("says today's crossword is unavailable when its history was missing", async () => {
    serve(await buildCrosswordDaily(puzzle, "2000-01-01"), null, buildCrosswordOmissionRecord(today));
    render(<CrosswordGame locale="pt-BR" />);
    expect(await screen.findByText(pt.crosswordUnavailable)).toBeInTheDocument();
    expect(screen.getByTestId("game-missing")).toHaveAttribute("data-error-kind", "unavailable");
    expect(screen.queryByText(pt.crosswordArtifactMissing)).not.toBeInTheDocument();
    expect(screen.queryByTestId("game-board")).not.toBeInTheDocument();
  });

  it("says today's crossword is unavailable after a generation error, without the internal reason", async () => {
    const reason = "generation failed: database disk image is malformed";
    serve(null, null, buildCrosswordOmissionRecord(today, reason));
    render(<CrosswordGame locale="en" />);
    expect(await screen.findByText(en.crosswordUnavailable)).toBeInTheDocument();
    expect(screen.getByTestId("game-missing")).not.toHaveTextContent(/generation failed|malformed/);
    expect(screen.queryByTestId("game-board")).not.toBeInTheDocument();
  });

  it("still says not published yet when nothing for today exists", async () => {
    serve(null, null, null);
    render(<CrosswordGame locale="pt-BR" />);
    expect(await screen.findByText(pt.crosswordArtifactMissing)).toBeInTheDocument();
    expect(screen.queryByText(pt.crosswordUnavailable)).not.toBeInTheDocument();
  });

  it("does not play an earlier day's board as today's", async () => {
    serve(await buildCrosswordDaily(puzzle, "2000-01-01"));
    render(<CrosswordGame locale="pt-BR" />);
    expect(await screen.findByText(pt.crosswordArtifactMissing)).toBeInTheDocument();
    expect(screen.queryByTestId("game-board")).not.toBeInTheDocument();
  });

  it("plays today's board published ahead in data/next/", async () => {
    serve(await buildCrosswordDaily(puzzle, "2000-01-01"), daily);
    await renderGame();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(screen.getAllByRole("textbox")).toHaveLength(puzzle.cells.length);
  });
});
