import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import validPuzzle from "../../tests/fixtures/strands.daily.json";
import type { StrandsPuzzle, StrandsWord } from "../../lib/strands-types";
import { strandsWordKey } from "../../lib/strands-types";
import { getMessages } from "../../i18n/catalog";
import { loadPlayerStats, recordMatchOnce } from "../../lib/player-stats";
import { dayAfter, onDay, serveDailyBoard } from "../../test/stale-daily";
import { ACCEPT_FLASH_MS } from "../WordSearch/use-accept-flash";
import { StrandsGame } from "./StrandsGame";
import { strandsMatchId } from "./useStrandsGame";
import { pathFromCells } from "./trail";

const puzzle = validPuzzle as unknown as StrandsPuzzle;
const tPt = getMessages("pt-BR").strands;
const messagesPt = getMessages("pt-BR");

function cell(row: number, col: number): HTMLElement {
  return document.querySelector<HTMLElement>(`[data-row="${row}"][data-col="${col}"]`)!;
}

function selectByHandlers(word: StrandsWord) {
  const path = pathFromCells(word.cells);
  const first = path[0]!;
  fireEvent.pointerDown(cell(first.row, first.col), { pointerId: 1, buttons: 1 });
  for (const step of path.slice(1)) {
    fireEvent.pointerMove(cell(step.row, step.col), { pointerId: 1, buttons: 1 });
  }
  const last = path[path.length - 1]!;
  fireEvent.pointerUp(cell(last.row, last.col), { pointerId: 1, buttons: 0 });
}

function tapCell(row: number, col: number, pointerId = 1) {
  fireEvent.pointerDown(cell(row, col), { pointerId, buttons: 1 });
  fireEvent.pointerUp(cell(row, col), { pointerId, buttons: 0 });
}

function tapPathAndConfirm(word: StrandsWord) {
  const path = pathFromCells(word.cells);
  for (const step of path) {
    tapCell(step.row, step.col);
  }
  fireEvent.click(screen.getByTestId("strands-confirm"));
}

function press(key: string) {
  const target = document.activeElement ?? screen.getByRole("grid");
  fireEvent.keyDown(target, { key });
}

function statusRegion(): HTMLElement {
  return screen.getByRole("status");
}

describe("StrandsGame board", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("reveals the theme and tracks progress in text", () => {
    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    expect(screen.getByTestId("strands-theme")).toHaveTextContent(puzzle.theme["pt-BR"]);
    expect(screen.getByTestId("found-counter")).toHaveTextContent(tPt.progress(0, puzzle.words.length));
    expect(screen.getByTestId("spangram-status")).toHaveTextContent(tPt.spangramStatusPending);
    expect(screen.getByTestId("progress-announcement")).toHaveTextContent(
      tPt.progressAnnouncement(0, puzzle.words.length, false),
    );
  });

  it("finds the spangram by pointer trail and marks it in text and class", async () => {
    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    const spangram = puzzle.words.find((word) => word.is_spangram)!;
    selectByHandlers(spangram);

    await waitFor(() => {
      expect(screen.getByTestId("found-counter")).toHaveTextContent(tPt.progress(1, puzzle.words.length));
    });
    expect(screen.getByTestId("spangram-status")).toHaveTextContent(tPt.spangramStatusFound);
    const item = document.querySelector(`[data-spangram="true"]`)!;
    expect(item).toHaveClass("is-found");
    expect(item).toHaveClass("is-spangram");
    expect(item).toHaveTextContent(spangram.labels["pt-BR"]);
    expect(item.textContent).toMatch(/palavra-chave do tema encontrada/);
  });

  it("builds a trail with keyboard Space/Enter and cancels with Escape", async () => {
    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    const spangram = puzzle.words.find((word) => word.is_spangram)!;
    const path = pathFromCells(spangram.cells);
    cell(0, 0).focus();

    for (let i = 0; i < path[0]!.row; i++) press("ArrowDown");
    for (let i = 0; i < path[0]!.col; i++) press("ArrowRight");
    press(" ");

    for (const step of path.slice(1)) {
      const focused = document.activeElement as HTMLElement;
      const row = Number(focused.dataset.row);
      const col = Number(focused.dataset.col);
      if (step.row > row) press("ArrowDown");
      else if (step.row < row) press("ArrowUp");
      if (step.col > col) press("ArrowRight");
      else if (step.col < col) press("ArrowLeft");
    }

    press("Enter");

    await waitFor(() => {
      expect(screen.getByTestId("spangram-status")).toHaveTextContent(tPt.spangramStatusFound);
    });

    press(" ");
    press("Escape");
    expect(screen.getByRole("status")).toHaveTextContent(tPt.cancelFeedback);
  });

  it("announces a miss for a wrong three-letter trail", async () => {
    const { container } = render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    fireEvent.pointerDown(cell(0, 0), { pointerId: 1, buttons: 1 });
    fireEvent.pointerMove(cell(0, 1), { pointerId: 1, buttons: 1 });
    fireEvent.pointerMove(cell(0, 2), { pointerId: 1, buttons: 1 });
    fireEvent.pointerUp(cell(0, 2), { pointerId: 1 });

    await waitFor(() => {
      expect(statusRegion().textContent).toMatch(/não é uma palavra|ALP/i);
    });
    expect(container.querySelector(".game-actions")).toHaveClass("is-incorrect");
    expect(container.querySelector(".game-actions")).toHaveAttribute("data-feedback", "incorrect");
  });

  it("clears a short drag and shows too-short feedback", async () => {
    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    fireEvent.pointerDown(cell(0, 0), { pointerId: 1, buttons: 1 });
    fireEvent.pointerMove(cell(0, 1), { pointerId: 1, buttons: 1 });
    fireEvent.pointerUp(cell(0, 1), { pointerId: 1, buttons: 0 });

    await waitFor(() => {
      expect(statusRegion()).toHaveTextContent(tPt.tooShortFeedback);
    });
    expect(cell(0, 0)).not.toHaveClass("is-selected");
    expect(cell(0, 1)).not.toHaveClass("is-selected");
    expect(screen.getByTestId("strands-confirm")).toBeDisabled();
  });

  it("builds a long word by taps and confirms with the button", async () => {
    const { container } = render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    const member = puzzle.words.find((word) => !word.is_spangram)!;
    expect(member.cells.length).toBeGreaterThanOrEqual(4);

    const path = pathFromCells(member.cells);
    for (const step of path.slice(0, 3)) {
      tapCell(step.row, step.col);
    }
    expect(statusRegion().textContent).toMatch(/Trilha:/);
    expect(screen.getByTestId("strands-confirm")).toBeEnabled();
    expect(container.querySelector(".game-actions")).not.toHaveClass("is-correct");
    expect(container.querySelector(".game-actions")).not.toHaveAttribute("data-feedback");

    for (const step of path.slice(3)) {
      tapCell(step.row, step.col);
    }
    fireEvent.click(screen.getByTestId("strands-confirm"));

    await waitFor(() => {
      expect(screen.getByTestId("found-counter")).toHaveTextContent(
        tPt.progress(1, puzzle.words.length),
      );
    });
    expect(statusRegion()).toHaveTextContent(
      tPt.foundFeedback(member.labels["pt-BR"], 1, puzzle.words.length),
    );
    expect(container.querySelector(".game-actions")).toHaveClass("is-correct");
    expect(container.querySelector(".game-actions")).toHaveAttribute("data-feedback", "correct");
  });

  it("undoes the last letter when the previous cell is tapped again", () => {
    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    tapCell(0, 0);
    tapCell(0, 1);
    expect(statusRegion().textContent).toMatch(/AL/);
    tapCell(0, 0);
    expect(statusRegion().textContent).toMatch(/Trilha: A\./);
    expect(statusRegion().textContent).not.toMatch(/AL/);
  });

  it("reports a repeat when the same word is found twice", async () => {
    const { container } = render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    const member = puzzle.words.find((word) => !word.is_spangram)!;
    tapPathAndConfirm(member);

    await waitFor(() => {
      expect(screen.getByTestId("found-counter")).toHaveTextContent(
        tPt.progress(1, puzzle.words.length),
      );
    });

    tapPathAndConfirm(member);

    await waitFor(() => {
      expect(statusRegion()).toHaveTextContent(
        tPt.repeatFeedback(member.labels["pt-BR"]),
      );
    });
    expect(screen.getByTestId("found-counter")).toHaveTextContent(
      tPt.progress(1, puzzle.words.length),
    );
    expect(container.querySelector(".game-actions")).not.toHaveClass("is-correct");
    expect(container.querySelector(".game-actions")).not.toHaveClass("is-incorrect");
    expect(container.querySelector(".game-actions")).not.toHaveAttribute("data-feedback");
  });

  it("announces progress in the status when a word is found", async () => {
    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    const spangram = puzzle.words.find((word) => word.is_spangram)!;
    selectByHandlers(spangram);

    await waitFor(() => {
      expect(statusRegion()).toHaveTextContent(
        tPt.spangramFeedback(spangram.labels["pt-BR"], 1, puzzle.words.length),
      );
    });
    expect(statusRegion().textContent).toMatch(/1 de 7 palavras/);
  });

  it("keeps Confirm and Clear disabled until a trail exists", () => {
    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    expect(screen.getByTestId("strands-confirm")).toBeDisabled();
    expect(screen.getByTestId("strands-clear")).toBeDisabled();
    tapCell(0, 0);
    expect(screen.getByTestId("strands-confirm")).toBeEnabled();
    expect(screen.getByTestId("strands-clear")).toBeEnabled();
    fireEvent.click(screen.getByTestId("strands-clear"));
    expect(statusRegion()).toHaveTextContent(tPt.cancelFeedback);
    expect(screen.getByTestId("strands-confirm")).toBeDisabled();
  });
});

describe("StrandsGame load states", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows the loading state while the artifact is fetched", () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockReturnValue(new Promise(() => {})),
    );
    render(<StrandsGame locale="pt-BR" baseUrl="http://localhost:3000" />);
    expect(screen.getByTestId("strands-loading")).toHaveTextContent(tPt.loading);
  });

  it("shows missing with retry when the day has no artifact", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    render(<StrandsGame locale="pt-BR" baseUrl="http://localhost:3000" />);
    await waitFor(() => {
      expect(screen.getByText(tPt.artifactMissing)).toBeInTheDocument();
    });
    expect(screen.getByTestId("game-missing")).toHaveAttribute("data-error-kind", "missing");
    expect(screen.getByTestId("game-retry")).toHaveTextContent(tPt.retry);
  });

  it("shows incompatible when the schema version does not match", async () => {
    const broken = { ...structuredClone(puzzle), schema_version: "kpop-strands-puzzle-v0" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(broken))));
    render(<StrandsGame locale="pt-BR" baseUrl="http://localhost:3000" />);
    await waitFor(() => {
      expect(screen.getByText(tPt.incompatibleVersion)).toBeInTheDocument();
    });
    expect(screen.getByTestId("game-missing")).toHaveAttribute("data-error-kind", "incompatible");
  });

  it("shows offline when fetch fails with a network error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    render(<StrandsGame locale="pt-BR" baseUrl="http://localhost:3000" />);
    await waitFor(() => {
      expect(screen.getByText(tPt.offline)).toBeInTheDocument();
    });
    expect(screen.getByTestId("game-missing")).toHaveAttribute("data-error-kind", "offline");
  });

  it("shows invalid for a corrupt payload (manifest-style failure)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(JSON.stringify({ not: "strands" }))),
    );
    render(<StrandsGame locale="pt-BR" baseUrl="http://localhost:3000" />);
    await waitFor(() => {
      expect(screen.getByText(tPt.loadError)).toBeInTheDocument();
    });
    expect(screen.getByTestId("game-missing")).toHaveAttribute("data-error-kind", "invalid");
  });

  it.each([
    { day: puzzle.reference_date, showsNotice: false },
    { day: dayAfter(puzzle.reference_date), showsNotice: true },
  ])("shows the stale-board notice on $day: $showsNotice", async ({ day, showsNotice }) => {
    onDay(day);
    serveDailyBoard(puzzle);
    try {
      render(<StrandsGame locale="pt-BR" baseUrl="http://localhost:3000" />);
      await screen.findByTestId("found-counter");
      expect(screen.queryByTestId("stale-daily-notice") !== null).toBe(showsNotice);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it("retries after a missing load", async () => {
    const fetchMock = vi
      .fn<(url: string, options?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockResolvedValue(new Response(JSON.stringify(puzzle)));
    vi.stubGlobal("fetch", fetchMock);

    render(<StrandsGame locale="pt-BR" baseUrl="http://localhost:3000" />);
    await waitFor(() => expect(screen.getByTestId("game-retry")).toBeInTheDocument());
    fireEvent.click(screen.getByTestId("game-retry"));
    await waitFor(() => {
      expect(screen.getByTestId("game-board")).toBeInTheDocument();
    });
    expect(within(screen.getByTestId("game-board")).getByTestId("strands-theme")).toBeInTheDocument();
  });
});

describe("StrandsGame saved round", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.useRealTimers();
  });

  it("brings back the found words and the clock after a reload", () => {
    vi.useFakeTimers();
    const first = render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    selectByHandlers(puzzle.words[0]!);
    void act(() => void vi.advanceTimersByTime(3000));
    first.unmount();

    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    expect(screen.getByTestId("found-counter")).toHaveTextContent(tPt.progress(1, puzzle.words.length));
    expect(screen.getByTestId("game-board")).toHaveTextContent("00:03");
  });

  it("shows the result again after a finished round is reloaded, without counting it twice", () => {
    const first = render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    for (const word of puzzle.words) selectByHandlers(word);
    expect(screen.getByTestId("game-result")).toBeInTheDocument();
    first.unmount();

    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    expect(screen.getByTestId("game-result")).toBeInTheDocument();
    expect(screen.queryByTestId("daily-done")).not.toBeInTheDocument();
    expect(loadPlayerStats().games.strands).toMatchObject({ played: 1, won: 1 });
  });

  it("starts fresh when the save lists a word the board does not have", () => {
    localStorage.setItem(
      `kpop-strands-${puzzle.puzzle_id}`,
      JSON.stringify({ foundWordIds: ["other"], elapsedSeconds: 9, status: "completed" }),
    );
    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    expect(screen.getByTestId("found-counter")).toHaveTextContent(tPt.progress(0, puzzle.words.length));
  });

  it("does not let an in-progress tab overwrite a completed save", () => {
    vi.useFakeTimers();
    const key = `kpop-strands-${puzzle.puzzle_id}`;
    const completedIds = puzzle.words.map((word) => strandsWordKey(word));
    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    selectByHandlers(puzzle.words[0]!);
    void act(() => void vi.advanceTimersByTime(1000));
    expect(JSON.parse(localStorage.getItem(key)!).status).toBe("in_progress");

    localStorage.setItem(
      key,
      JSON.stringify({
        foundWordIds: completedIds,
        elapsedSeconds: 12,
        status: "completed",
      }),
    );

    void act(() => void vi.advanceTimersByTime(2000));
    expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({
      status: "completed",
      foundWordIds: completedIds,
    });
  });

  it("does not let a give-up tab overwrite a completed win, and stats stay at one play", async () => {
    const key = `kpop-strands-${puzzle.puzzle_id}`;
    const completedIds = puzzle.words.map((word) => strandsWordKey(word));

    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    selectByHandlers(puzzle.words[0]!);
    expect(JSON.parse(localStorage.getItem(key)!).status).toBe("in_progress");

    localStorage.setItem(
      key,
      JSON.stringify({
        foundWordIds: completedIds,
        elapsedSeconds: 12,
        status: "completed",
      }),
    );
    expect(recordMatchOnce("strands", strandsMatchId(puzzle), true, puzzle.reference_date)).toBe(true);
    expect(loadPlayerStats().games.strands).toMatchObject({ played: 1, won: 1 });

    fireEvent.click(screen.getByRole("button", { name: messagesPt.giveUp }));
    fireEvent.click(screen.getByRole("button", { name: messagesPt.giveUpConfirmAction }));
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem(key)!)).toMatchObject({
        status: "completed",
        foundWordIds: completedIds,
      });
    });
    expect(loadPlayerStats().games.strands).toMatchObject({ played: 1, won: 1 });
  });
});

describe("StrandsGame give up", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => cleanup());

  it("asks for confirmation before ending the round", async () => {
    const { container } = render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    fireEvent.click(screen.getByRole("button", { name: messagesPt.giveUp }));
    expect(screen.getByRole("dialog")).toHaveTextContent(messagesPt.giveUpConfirmTitle);
    fireEvent.click(screen.getByRole("button", { name: messagesPt.giveUpConfirmAction }));
    await waitFor(() => {
      expect(screen.getByTestId("game-result")).toBeInTheDocument();
      expect(screen.getByTestId("game-result").querySelector("h2")).toHaveAttribute("data-feedback", "result");
    });
    const actions = container.querySelector(".game-actions");
    expect(actions).toHaveClass("is-complete");
    expect(actions).not.toHaveClass("is-correct");
    expect(actions).not.toHaveClass("is-incorrect");
    expect(actions).not.toHaveAttribute("data-feedback");
  });
});

describe("StrandsGame accept feedback", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function stubMotion(reduced: boolean) {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: reduced && query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: vi.fn<MediaQueryList["addEventListener"]>(),
        removeEventListener: vi.fn<MediaQueryList["removeEventListener"]>(),
      })),
    );
  }

  it("marks accepted letters with is-just-accepted and clears the flash timer", async () => {
    expect(ACCEPT_FLASH_MS).toBe(180);
    stubMotion(false);
    vi.stubGlobal("navigator", { vibrate: vi.fn<Navigator["vibrate"]>(() => true) });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

    const { unmount } = render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    const member = puzzle.words.find((word) => !word.is_spangram)!;
    const path = pathFromCells(member.cells);

    await act(async () => {
      selectByHandlers(member);
    });

    for (const step of path) {
      expect(cell(step.row, step.col)).toHaveClass("is-just-accepted");
    }
    expect(statusRegion()).toHaveTextContent(
      tPt.foundFeedback(member.labels["pt-BR"], 1, puzzle.words.length),
    );

    await act(async () => {
      vi.advanceTimersByTime(ACCEPT_FLASH_MS);
    });
    for (const step of path) {
      expect(cell(step.row, step.col)).not.toHaveClass("is-just-accepted");
    }

    const member2 = puzzle.words.find(
      (word) => !word.is_spangram && word !== member,
    )!;
    await act(async () => {
      selectByHandlers(member2);
    });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("calls navigator.vibrate when supported and reduced motion is off", async () => {
    stubMotion(false);
    const vibrate = vi.fn<Navigator["vibrate"]>(() => true);
    vi.stubGlobal("navigator", { vibrate });

    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    const spangram = puzzle.words.find((word) => word.is_spangram)!;
    selectByHandlers(spangram);

    await waitFor(() => {
      expect(statusRegion()).toHaveTextContent(
        tPt.spangramFeedback(spangram.labels["pt-BR"], 1, puzzle.words.length),
      );
    });
    expect(vibrate).toHaveBeenCalledWith(15);
    for (const step of pathFromCells(spangram.cells)) {
      expect(cell(step.row, step.col)).toHaveClass("is-just-accepted");
    }
  });

  it("does not vibrate with prefers-reduced-motion but still announces and marks letters", async () => {
    stubMotion(true);
    const vibrate = vi.fn<Navigator["vibrate"]>(() => true);
    vi.stubGlobal("navigator", { vibrate });

    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    const spangram = puzzle.words.find((word) => word.is_spangram)!;
    selectByHandlers(spangram);

    await waitFor(() => {
      expect(statusRegion()).toHaveTextContent(
        tPt.spangramFeedback(spangram.labels["pt-BR"], 1, puzzle.words.length),
      );
    });
    expect(vibrate).not.toHaveBeenCalled();
    for (const step of pathFromCells(spangram.cells)) {
      expect(cell(step.row, step.col)).toHaveClass("is-just-accepted");
    }
    expect(statusRegion()).toHaveAttribute("role", "status");
  });

  it("does not vibrate when navigator.vibrate is missing and still announces", async () => {
    stubMotion(false);
    vi.stubGlobal("navigator", {});

    render(<StrandsGame locale="pt-BR" puzzle={puzzle} />);
    const member = puzzle.words.find((word) => !word.is_spangram)!;
    selectByHandlers(member);

    await waitFor(() => {
      expect(statusRegion()).toHaveTextContent(
        tPt.foundFeedback(member.labels["pt-BR"], 1, puzzle.words.length),
      );
    });
    for (const step of pathFromCells(member.cells)) {
      expect(cell(step.row, step.col)).toHaveClass("is-just-accepted");
    }
  });
});
