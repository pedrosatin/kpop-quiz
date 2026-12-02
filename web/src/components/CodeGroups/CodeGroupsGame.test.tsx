import { act, cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import validPuzzleJson from "../../../public/data/code-groups.pilot.json";
import { getMessages } from "../../i18n/catalog";
import { loadPlayerStats, markGameMatchRecorded } from "../../lib/player-stats";
import { CodeGroupsGame } from "./CodeGroupsGame";
import { CodeGroupsGameContent } from "./CodeGroupsGameContent";
import { generateShareText } from "./code-groups-text";
import { RESULT_GUARD_MS } from "../Results/use-result-action-guard";
import type { CodeGroupsPuzzle } from "../../data/code-groups";
import { formatCalendarDate } from "../../lib/format-date";
import { dayAfter, onDay, resetStaleDaily, serveDailyBoard, trackDailyParam } from "../../test/stale-daily";

// The committed pilot artifact is the fixed example and carries a valid
// identity hash, so it doubles as the frozen fixture of these tests.
const puzzle = validPuzzleJson as unknown as CodeGroupsPuzzle;
const pt = getMessages("pt-BR");
const STORAGE_KEY = `kpop-code-${puzzle.reference_date}`;

// The result buttons ignore activation for a moment after they appear; tests
// advance a mocked clock past the guard before pressing them.
let clock = 1000;

function renderGame(locale: "pt-BR" | "en" = "pt-BR") {
  return render(<CodeGroupsGame locale={locale} />);
}

function selectSlot(index: number, qid: string) {
  fireEvent.change(screen.getAllByRole("combobox")[index]!, {
    target: { value: qid },
  });
}

function guess(ids: string[]) {
  ids.forEach((id, index) => selectSlot(index, id));
  fireEvent.click(screen.getByRole("button", { name: pt.codeSubmit }));
}

/** Distinct orders of the secret that miss it, enough to run out of attempts. */
function wrongGuesses(count: number): string[][] {
  const orders = (ids: string[]): string[][] =>
    ids.length <= 1 ? [ids] : ids.flatMap((id, i) => orders(ids.filter((_, j) => j !== i)).map((rest) => [id, ...rest]));
  const secret = puzzle.secret as string[];
  return orders(secret).filter((ids) => ids.join() !== secret.join()).slice(0, count);
}

/** What a finished board shows: which controls are locked and what comes first. */
function finishedLayout() {
  const board = screen.getByTestId("game-board");
  const controls = [...board.querySelectorAll<HTMLSelectElement | HTMLButtonElement>("form select, form button")];
  const parts = { result: ".code-result", form: "form", history: ".code-history" } as const;
  const order = (Object.keys(parts) as Array<keyof typeof parts>)
    .map((name) => ({ name, node: board.querySelector(parts[name])! }))
    .sort((a, b) => (a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
    .map(({ name }) => name);
  return {
    locked: controls.map((control) => control.disabled && control.matches(":disabled")),
    order,
    counter: screen.queryByTestId("code-remaining") !== null,
  };
}

// The loader takes the pilot as today's board only on its own date.
function onPuzzleDay() {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(`${puzzle.reference_date}T15:00:00Z`));
}

async function settle() {
  // Lets the effects an async artifact load schedules run (jsdom rAF).
  await new Promise((resolve) => setTimeout(resolve, 50));
  await act(async () => {});
}

describe("CodeGroupsGame", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    onPuzzleDay();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("prevents repeated Enter from submitting extra attempts", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(puzzle))));
    renderGame();
    await screen.findAllByRole("combobox");
    const button = screen.getByRole("button", { name: pt.codeSubmit });
    expect(fireEvent.keyDown(button, { key: "Enter", repeat: true, cancelable: true })).toBe(false);
    expect(fireEvent.keyDown(screen.getAllByRole("combobox")[0]!, { key: "ArrowDown", repeat: true, cancelable: true })).toBe(true);
    expect(screen.getByTestId("code-remaining")).toHaveTextContent("10");
  });

  it("loads the daily artifact and renders six symbols in the slots", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(puzzle))));
    renderGame();
    expect(await screen.findAllByRole("combobox")).toHaveLength(4);
    const options = screen.getAllByRole("option");
    // The six symbols offered in every one of the four slots.
    expect(options.filter((option) => (option as HTMLOptionElement).value !== "")).toHaveLength(24);
    expect(screen.getByText(pt.codeSequenceNote)).toBeInTheDocument();
    expect(screen.getByTestId("code-remaining")).toHaveTextContent("10");
  });

  it("accepts a correct guess, records the stats once and shows the cited result", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(puzzle)))));
    renderGame();
    await screen.findAllByRole("combobox");
    guess(puzzle.secret as string[]);

    expect(screen.getByRole("heading", { level: 2, name: pt.codeResultWon })).toHaveAttribute("data-feedback", "result");
    expect(document.activeElement).toBe(screen.getByTestId("game-result"));
    // The result replaces the attempts counter.
    expect(screen.queryByTestId("code-remaining")).toBeNull();
    expect(screen.getAllByRole("link", { name: /· Wikidata$/ })).toHaveLength(6);
    expect(loadPlayerStats().games.code?.played).toBe(1);

    // A reload of the finished game must not replay the stats.
    cleanup();
    renderGame();
    await screen.findByRole("heading", { level: 2, name: pt.codeResultWon });
    await settle();
    expect(loadPlayerStats().games.code?.played).toBe(1);
    // A restored result does not move focus.
    expect(document.activeElement).toBe(document.body);
  });

  it("counts exact and misplaced groups like the generator does", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(puzzle))));
    renderGame();
    await screen.findAllByRole("combobox");
    guess([puzzle.secret[1]!, puzzle.secret[0]!, puzzle.secret[2]!, puzzle.secret[3]!]);
    expect(screen.getByText(pt.codeGuessSummary(2, 2))).toBeInTheDocument();

    const unused = puzzle.symbols.map((s) => s.qid).filter((id) => !puzzle.secret.includes(id));
    guess([unused[0]!, unused[1]!, puzzle.secret[0]!, puzzle.secret[1]!]);
    expect(screen.getByText(pt.codeGuessSummary(0, 2))).toBeInTheDocument();
    expect(screen.getByTestId("code-remaining")).toHaveTextContent("8");
  });

  it("rejects an incomplete or repeated selection without spending an attempt", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(puzzle))));
    renderGame();
    await screen.findAllByRole("combobox");
    fireEvent.click(screen.getByRole("button", { name: pt.codeSubmit }));
    expect(screen.getByText(pt.codeChooseAll)).toBeInTheDocument();
    expect(screen.getByTestId("code-remaining")).toHaveTextContent("10");

    guess([puzzle.secret[0]!, puzzle.secret[0]!, puzzle.secret[1]!, puzzle.secret[2]!]);
    expect(screen.getByText(pt.codeChooseDistinct)).toBeInTheDocument();
    expect(screen.getByTestId("code-remaining")).toHaveTextContent("10");
    expect(document.querySelectorAll(".code-history li")).toHaveLength(0);
  });

  it.each(["pt-BR", "en"] as const)("refuses a guess already sent without spending an attempt (%s)", async (locale) => {
    const messages = getMessages(locale);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(puzzle))));
    renderGame(locale);
    await screen.findAllByRole("combobox");
    const played = [puzzle.secret[1]!, puzzle.secret[0]!, puzzle.secret[2]!, puzzle.secret[3]!];
    const send = () => fireEvent.click(screen.getByRole("button", { name: messages.codeSubmit }));
    played.forEach((id, index) => selectSlot(index, id));
    send();
    expect(screen.getByTestId("code-remaining")).toHaveTextContent("9/10");
    // The slots keep the last guess, so sending again repeats it.
    send();
    expect(screen.getByRole("status")).toHaveTextContent(messages.codeAlreadyGuessed);
    expect(screen.getByTestId("code-remaining")).toHaveTextContent("9/10");
    expect(document.querySelectorAll(".code-history li")).toHaveLength(1);
    // The same groups in another order are a new guess.
    selectSlot(2, played[3]!);
    selectSlot(3, played[2]!);
    send();
    expect(screen.getByTestId("code-remaining")).toHaveTextContent("8/10");
    expect(screen.getByRole("status")).not.toHaveTextContent(messages.codeAlreadyGuessed);
  });

  it.each([
    ["won", () => [puzzle.secret as string[]]],
    ["lost", () => wrongGuesses(puzzle.max_attempts)],
  ] as const)("locks the form the moment the round is %s, as a reload shows it", async (_, guesses) => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(puzzle)))));
    renderGame();
    await screen.findAllByRole("combobox");
    for (const ids of guesses()) guess(ids);
    const finishedHere = finishedLayout();
    expect(finishedHere.locked).toEqual([true, true, true, true, true]);
    expect(finishedHere.order).toEqual(["result", "form", "history"]);
    expect(finishedHere.counter).toBe(false);

    cleanup();
    renderGame();
    await screen.findByTestId("game-result");
    expect(finishedLayout()).toEqual(finishedHere);
  });

  it("resumes a save that holds the same guess twice, from before repeats were refused", async () => {
    const played = puzzle.secret.slice(1).concat(puzzle.secret.slice(0, 1));
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ puzzle_id: puzzle.puzzle_id, history: [played, played], selection: played }),
    );
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(puzzle))));
    renderGame();
    expect(await screen.findAllByText(pt.codeGuessSummary(0, 4))).toHaveLength(2);
    expect(screen.getByTestId("code-remaining")).toHaveTextContent("8/10");
    fireEvent.click(screen.getByRole("button", { name: pt.codeSubmit }));
    expect(screen.getByRole("status")).toHaveTextContent(pt.codeAlreadyGuessed);
    expect(document.querySelectorAll(".code-history li")).toHaveLength(2);
    guess(puzzle.secret as string[]);
    expect(screen.getByRole("heading", { level: 2, name: pt.codeResultWon })).toBeInTheDocument();
  });

  it("offers a working retry when the artifact is missing or invalid", async () => {
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => {
        calls += 1;
        if (calls === 1) {
          return Promise.resolve(new Response(JSON.stringify({ ...puzzle, mode: "daily" })));
        }
        return Promise.resolve(new Response(JSON.stringify(puzzle)));
      }),
    );
    renderGame();
    expect(await screen.findByTestId("game-missing")).toHaveTextContent(pt.loadError);
    fireEvent.click(screen.getByTestId("game-retry"));
    expect(await screen.findAllByRole("combobox")).toHaveLength(4);
  });

  it("keeps the missing copy for a day without the artifact", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("", { status: 404 })));
    renderGame();
    expect(await screen.findByTestId("game-missing")).toHaveTextContent(pt.codeArtifactMissing);
  });

  it("resumes progress saved under kpop-code-<date>", async () => {
    const played = puzzle.secret.slice(1).concat(puzzle.secret.slice(0, 1));
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ puzzle_id: puzzle.puzzle_id, history: [played], selection: ["", "", "", ""] }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(puzzle))));
    renderGame();
    expect(await screen.findByText(pt.codeGuessSummary(0, 4))).toBeInTheDocument();
    expect(screen.getByTestId("code-remaining")).toHaveTextContent("9");
    // The resumed board is playable and finishing it works.
    guess(puzzle.secret as string[]);
    expect(screen.getByRole("heading", { level: 2, name: pt.codeResultWon })).toBeInTheDocument();
  });

  it("drops a save with a group outside the symbols or an impossible shape", async () => {
    const bogus = puzzle.secret.slice(1).concat("Q999999");
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ history: [bogus], selection: ["", "", "", ""] }));
    localStorage.setItem("kpop-code-2020-01-01", JSON.stringify({ history: [], selection: ["", "", "", ""] }));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(puzzle))));
    renderGame();
    await screen.findAllByRole("combobox");
    expect(document.querySelectorAll(".code-history li")).toHaveLength(0);
    // The save of another day was pruned.
    expect(localStorage.getItem("kpop-code-2020-01-01")).toBeNull();
  });

  it("records a restored finished game exactly once", async () => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ puzzle_id: puzzle.puzzle_id, history: [puzzle.secret], selection: ["", "", "", ""] }),
    );
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(puzzle)))));
    renderGame();
    await screen.findByRole("heading", { level: 2, name: pt.codeResultWon });
    await settle();
    expect(loadPlayerStats().games.code?.played).toBe(1);

    cleanup();
    renderGame();
    await screen.findByRole("heading", { level: 2, name: pt.codeResultWon });
    await settle();
    expect(loadPlayerStats().games.code?.played).toBe(1);
  });

  it("does not count a restored game whose finish was already recorded", async () => {
    markGameMatchRecorded("code", `code-${puzzle.puzzle_id}`);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ puzzle_id: puzzle.puzzle_id, history: [puzzle.secret], selection: ["", "", "", ""] }),
    );
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(puzzle))));
    renderGame();
    await screen.findByRole("heading", { level: 2, name: pt.codeResultWon });
    await settle();
    expect(loadPlayerStats().games.code?.played).toBe(0);
  });
});

describe("CodeGroupsGame republished day", () => {
  // Another board for the same date: a different id and a different secret.
  // It is rendered past the loader, whose identity hash it would not match.
  const republished: CodeGroupsPuzzle = {
    ...puzzle,
    puzzle_id: "f".repeat(64),
    secret: [...puzzle.secret].reverse(),
  };

  function serve(board: CodeGroupsPuzzle) {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(JSON.stringify(board)))));
  }

  function renderBoard(board: CodeGroupsPuzzle) {
    return render(<CodeGroupsGameContent puzzle={board} locale="pt-BR" messages={pt} />);
  }

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    onPuzzleDay();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("does not apply the guesses saved for another board of the same date", async () => {
    const played = puzzle.secret.slice(1).concat(puzzle.secret.slice(0, 1));
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ puzzle_id: puzzle.puzzle_id, history: [played], selection: ["", "", "", ""] }));
    renderBoard(republished);
    expect(screen.getAllByRole("combobox")).toHaveLength(4);
    expect(document.querySelectorAll(".code-history li")).toHaveLength(0);
    expect(screen.getByTestId("code-remaining")).toHaveTextContent(String(puzzle.max_attempts));
  });

  it("shows the day as done after a republished board and does not count it again", async () => {
    serve(puzzle);
    renderGame();
    await screen.findAllByRole("combobox");
    guess(puzzle.secret as string[]);
    await settle();
    const before = loadPlayerStats();
    expect(before.games.code).toMatchObject({ played: 1, won: 1, currentStreak: 1 });

    cleanup();
    renderBoard(republished);
    expect(screen.getByTestId("daily-done")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: pt.dailyDoneTitle })).toBeInTheDocument();
    expect(screen.queryAllByRole("combobox")).toHaveLength(0);
    await settle();
    expect(loadPlayerStats()).toEqual(before);
  });

  it("shows the day as done for a save and a count from before the board id was kept", async () => {
    markGameMatchRecorded("code", `code-${puzzle.puzzle_id}`);
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ history: [puzzle.secret], selection: ["", "", "", ""] }));
    serve(puzzle);
    renderGame();
    expect(await screen.findByTestId("daily-done")).toBeInTheDocument();
    await settle();
    expect(loadPlayerStats().games.code.played).toBe(0);
  });
});

describe("CodeGroups share", () => {
  const original = {
    share: Object.getOwnPropertyDescriptor(navigator, "share"),
    clipboard: Object.getOwnPropertyDescriptor(navigator, "clipboard"),
  };

  function setNavigator(key: "share" | "clipboard", value: unknown) {
    Object.defineProperty(navigator, key, { configurable: true, value });
  }

  async function winAndShare() {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(puzzle))));
    renderGame();
    await screen.findAllByRole("combobox");
    guess(puzzle.secret as string[]);
    clock += RESULT_GUARD_MS + 1;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: pt.copyResult }));
    });
  }

  beforeEach(() => {
    localStorage.clear();
    clock += RESULT_GUARD_MS * 2;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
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

  it("builds a spoiler-free Mastermind grid with the game link", () => {
    const history = [
      { ids: puzzle.secret.slice(1).concat(puzzle.secret.slice(0, 1)), exact: 0, misplaced: 4 },
      { ids: [...puzzle.secret], exact: 4, misplaced: 0 },
    ];
    // Pilot fixture keeps 2026-10-12; share snapshots use the first published daily date.
    const dailyPuzzle = { ...puzzle, reference_date: "2026-10-19" };
    const text = generateShareText(dailyPuzzle, history, "pt-BR");
    expect(text).toContain("K-pop Quiz #1 · Código");
    expect(text).toContain(pt.codeShareWon(2));
    expect(text).toContain(pt.codeShareAttemptsLine(2));
    expect(text).toContain("🟨🟨🟨🟨");
    expect(text).toContain("🟩🟩🟩🟩");
    expect(text.endsWith(
      "\nhttps://kpopquiz.online/pt-br/codigo/?s=code",
    )).toBe(true);
    // No group name may reach the share text.
    for (const symbol of puzzle.symbols) {
      expect(text).not.toContain(symbol.name);
    }
    const en = generateShareText(dailyPuzzle, history, "en");
    expect(en).toContain("K-pop Quiz #1 · Code");
    expect(en).toContain("Code solved in 2 attempts.");
    expect(generateShareText(puzzle, history, "pt-BR")).toContain("K-pop Quiz · Código");
  });

  it("copies the result text through the clipboard and announces it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    await winAndShare();
    expect(writeText).toHaveBeenCalledWith(
      generateShareText(puzzle, [{ ids: [...puzzle.secret], exact: 4, misplaced: 0 }], "pt-BR"),
    );
    expect(screen.getByRole("button", { name: pt.copiedToClipboard })).toBeInTheDocument();
  });

  it("shows the text to copy by hand when the clipboard refuses", async () => {
    setNavigator("clipboard", { writeText: vi.fn().mockRejectedValue(new Error("denied")) });
    await winAndShare();
    const field = screen.getByRole("textbox", { name: pt.shareTextLabel });
    expect(field).toHaveAttribute("readonly");
    expect((field as HTMLTextAreaElement).value).toContain("K-pop Quiz · Código");
  });

  it("selects the whole text to copy by hand on focus and on click", async () => {
    setNavigator("clipboard", { writeText: vi.fn().mockRejectedValue(new Error("denied")) });
    await winAndShare();
    const field = screen.getByRole("textbox", { name: pt.shareTextLabel }) as HTMLTextAreaElement;
    const select = vi.spyOn(field, "select");
    fireEvent.focus(field);
    fireEvent.click(field);
    expect(select).toHaveBeenCalledTimes(2);
  });
});

describe("CodeGroups board from an earlier day", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    serveDailyBoard(puzzle);
  });

  afterEach(() => {
    resetStaleDaily();
    vi.restoreAllMocks();
  });

  async function playLoadedBoard() {
    render(<CodeGroupsGame locale="pt-BR" />);
    await screen.findAllByRole("combobox");
    guess(puzzle.secret as string[]);
  }

  it("shows the board's date and counts no daily match when today's is not out", async () => {
    onDay(dayAfter(puzzle.reference_date));
    const daily = trackDailyParam();
    await playLoadedBoard();

    expect(screen.getByTestId("stale-daily-notice")).toHaveTextContent(
      pt.staleDaily(formatCalendarDate(puzzle.reference_date, "pt-BR")),
    );
    expect(loadPlayerStats().games["code"]?.played ?? 0).toBe(0);
    await vi.waitFor(() => expect(daily()).toEqual(["no", "no"]));
  });

  it("keeps today's board as the daily challenge", async () => {
    onDay(puzzle.reference_date);
    const daily = trackDailyParam();
    await playLoadedBoard();

    expect(screen.queryByTestId("stale-daily-notice")).toBeNull();
    expect(loadPlayerStats().games["code"]?.played).toBe(1);
    await vi.waitFor(() => expect(daily()).toEqual(["yes", "yes"]));
  });
});
