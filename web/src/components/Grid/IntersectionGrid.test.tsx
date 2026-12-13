import { RESULT_GUARD_MS } from "../Results/use-result-action-guard";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CELL_GUARD_MS, IntersectionGrid, nextCellAfterGuess } from "./IntersectionGrid";
import { getMessages } from "../../i18n/catalog";
import type { IntersectionGrid as IntersectionGridType, Locale } from "../../lib/quiz-types";
import { setGameAnalyticsConsent } from "../../lib/game-analytics";
import {
  createInitialPlayerStats,
  loadPlayerStats,
  markGameMatchRecorded,
  recordMatchOnce,
  savePlayerStats,
} from "../../lib/player-stats";
import { completedDailyGames } from "../../lib/daily-progress";
import validGridJson from "../../tests/fixtures/grid.daily.json";
import legacyGridJson from "../../tests/fixtures/grid.published-legacy-20261026.json";
import publication13 from "../../tests/fixtures/grid-publication.2026-11-13.json";
import reusedGridJson from "../../tests/fixtures/grid.reused-20261112.json";
import { throwOnLocalStorage } from "../../test/throwing-storage";
import { cellKey, type GridCellState } from "./types";

const ptMessages = getMessages("pt-BR");
const STORAGE_KEY = `kpop-grid-${validGridJson.grid_id}`;
const MATCH_ID = `grid-${validGridJson.reference_date}`;

// One right group per cell, none repeated.
const WIN_PATH: [number, number, string][] = [
  [0, 0, "TWICE"],
  [0, 1, "EXO"],
  [0, 2, "WINNER"],
  [1, 0, "Wonder Girls"],
  [1, 1, "SHINee"],
  [1, 2, "BIGBANG"],
  [2, 0, "Miss A"],
  [2, 1, "aespa"],
  [2, 2, "BLACKPINK"],
];

// Wrong in 0,0 and in 0,1, each tried once: a repeat costs nothing.
const WRONG_IN_TOP_ROW = ["GOT7", "BLACKPINK", "WINNER", "Wonder Girls", "2PM", "Girls' Generation", "BIGBANG", "2NE1", "SHINee"];

let clock = 0;

function cellButton(row: number, col: number): HTMLButtonElement {
  return document.querySelector<HTMLButtonElement>(`.grid-cell-btn[data-row="${row}"][data-col="${col}"]`)!;
}

function status(): HTMLElement {
  return document.querySelector<HTMLElement>(".game-actions-message")!;
}

/** A click from a pointer; Enter and Space give detail 0. */
function tap(element: Element) {
  fireEvent.click(element, { detail: 1 });
}

/** Opens a cell and picks a group, as a player would with time between taps. */
function pick(row: number, col: number, name: string) {
  clock += CELL_GUARD_MS + 1;
  tap(cellButton(row, col));
  fireEvent.click(within(screen.getByRole("dialog")).getByText(name));
}

function emptyCells(): Record<string, GridCellState> {
  const cells: Record<string, GridCellState> = {};
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) cells[cellKey(r, c)] = { solved: false, failed: false };
  return cells;
}

async function renderReady() {
  const view = render(<IntersectionGrid locale="pt-BR" messages={ptMessages} />);
  await waitFor(() => expect(screen.getByRole("grid")).toBeInTheDocument());
  return view;
}

describe("IntersectionGrid orchestrator component", () => {
  beforeEach(() => {
    localStorage.clear();
    clock = 1000;
    // Same calendar day as the fixture board so the save stays on the legacy key.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${validGridJson.reference_date}T15:00:00Z`));
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => url.includes("grid-publication.") ? new Response(null, { status: 404 }) : new Response(JSON.stringify(validGridJson)))
    );
  });

  afterEach(() => {
    localStorage.clear();
    setGameAnalyticsConsent("", false);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows loading state then reveals 3x3 board with row and col criteria", async () => {
    render(<IntersectionGrid locale="pt-BR" messages={ptMessages} />);

    expect(screen.getByText(ptMessages.loading)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole("grid", { name: "Grade de grupos de K-pop" })).toBeInTheDocument();
    });

    expect(screen.getByText("9 palpites restantes")).toBeInTheDocument();
    expect(screen.getByText("0 de 9 casas certas")).toBeInTheDocument();

    expect(screen.getByText("Formado nos anos 2010")).toBeInTheDocument();
    expect(screen.getByText("Formado nos anos 2000")).toBeInTheDocument();
    expect(screen.getByText("4 integrantes")).toBeInTheDocument();
    expect(screen.getByText("JYP Entertainment")).toBeInTheDocument();
    expect(screen.getByText("SM Entertainment")).toBeInTheDocument();
    expect(screen.getByText("YG Entertainment")).toBeInTheDocument();
  });

  it("keeps the counters and the instructions in the action bar, below the board", async () => {
    await renderReady();

    const bar = document.querySelector<HTMLElement>(".game-actions")!;
    const board = screen.getByRole("grid");
    expect(board.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(bar).getByText("9 palpites restantes")).toBeInTheDocument();
    expect(within(bar).getByText("0 de 9 casas certas")).toBeInTheDocument();

    // The live region is mounted with the instructions; the counters stay out of it.
    expect(status()).toHaveAttribute("role", "status");
    expect(status()).toHaveAttribute("aria-live", "polite");
    expect(status()).toHaveTextContent(ptMessages.gridHint);
    expect(status()).not.toHaveTextContent("9 palpites restantes");
  });

  it("puts the action bar under the board, with no side column when nothing needs one", async () => {
    await renderReady();

    const card = document.querySelector("#grid")!;
    expect(card).toHaveClass("game-card--wide");
    const layout = card.querySelector(".game-layout")!;
    // Board first, then the action bar: reading and Tab order follow the screen.
    const [board, panel, ...rest] = [...layout.children];
    expect(rest).toEqual([]);
    expect(board).toHaveClass("grid-board-wrapper");
    expect(board!.contains(screen.getByRole("grid"))).toBe(true);
    expect(card.querySelector(".game-layout-side")).toBeNull();
    expect(panel).toHaveClass("game-actions");
    // The live message, then the counters and the give-up button, in the DOM as on screen.
    expect([...panel!.children].map((child) => child.className.split(" ")[0])).toEqual([
      "game-actions-message",
      "grid-progress",
      "btn",
    ]);
    expect(within(panel as HTMLElement).getByRole("button", { name: "Desistir" })).toBeInTheDocument();
  });

  it("keeps the correction notice in the side column and the action bar under the board", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${validGridJson.reference_date}T15:00:00Z`));
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("grid-publication.")) {
          return new Response(
            JSON.stringify({
              schema_version: "kpop-grid-publication-v1",
              reference_date: validGridJson.reference_date,
              grid_reference_date: validGridJson.reference_date,
              grid_id: validGridJson.grid_id,
              replaces: ["b".repeat(64)],
            }),
          );
        }
        return new Response(JSON.stringify(validGridJson));
      }),
    );
    render(<IntersectionGrid locale="pt-BR" />);
    await screen.findByTestId("game-board");
    const notice = screen.getByTestId("grid-correction");
    const side = document.querySelector(".game-layout-side")!;
    expect(side.contains(notice)).toBe(true);
    expect(side.querySelector(".game-actions")).toBeNull();
    const bar = side.nextElementSibling as HTMLElement;
    expect(bar).toHaveClass("game-actions");
    expect(within(bar).getByRole("button", { name: "Desistir" })).toBeInTheDocument();
  });

  it("keeps one live region, the same node from the first guess to the result", async () => {
    await renderReady();

    const statuses = () => document.querySelectorAll("#grid [role='status']");
    expect(statuses()).toHaveLength(1);
    const live = statuses()[0]!;
    expect(live.closest(".game-actions")).not.toBeNull();

    pick(0, 0, "TWICE");
    await waitFor(() => expect(live).toHaveTextContent("Certa: TWICE."));
    expect(statuses()).toHaveLength(1);
    expect(statuses()[0]).toBe(live);

    for (const name of WRONG_IN_TOP_ROW.slice(1)) pick(0, 1, name);
    const title = await screen.findByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ });
    expect(statuses()[0]).toBe(live);
    // The result takes the counters' place in the same panel, after the live region.
    const result = title.closest(".grid-result")!;
    expect(result.parentElement).toBe(live.parentElement);
    expect(live.compareDocumentPosition(result) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(document.querySelector(".grid-progress")).toBeNull();
    expect(within(result as HTMLElement).getByRole("button", { name: ptMessages.showSource })).toBeInTheDocument();
  });

  it("handles missing grid error with contextualized message and allows retrying", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 404 }))
    );

    render(<IntersectionGrid locale="pt-BR" messages={ptMessages} />);

    await waitFor(() => {
      expect(screen.getByText(ptMessages.gridDailyMissing)).toBeInTheDocument();
    });

    const retryBtn = screen.getByRole("button", { name: ptMessages.retry });

    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => url.includes("grid-publication.") ? new Response(null, { status: 404 }) : new Response(JSON.stringify(validGridJson)))
    );

    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(screen.getByRole("grid", { name: "Grade de grupos de K-pop" })).toBeInTheDocument();
    });
  });

  it("shows contextualized missing message in English when grid artifact is missing", async () => {
    const enMessages = getMessages("en");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 404 }))
    );

    render(<IntersectionGrid locale="en" messages={enMessages} />);

    await waitFor(() => {
      expect(screen.getByText(enMessages.gridDailyMissing)).toBeInTheDocument();
      expect(screen.getByText("Today's grid could not be generated or is temporarily unavailable.")).toBeInTheDocument();
    });
  });

  it("opens entity picker when clicking an empty cell and closes it", async () => {
    await renderReady();

    const cellBtn = screen.getAllByRole("button", { name: /Linha 1/ })[0]!;
    fireEvent.click(cellBtn);

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Escolha um grupo")).toBeInTheDocument();

    const closeBtn = screen.getByLabelText("Fechar");
    fireEvent.click(closeBtn);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(cellBtn).toHaveFocus();
  });

  it("moves focus into the picker and back to the cell when it closes", async () => {
    await renderReady();

    const cellBtn = screen.getAllByRole("button", { name: /Linha 1/ })[0]!;
    cellBtn.focus();
    fireEvent.click(cellBtn);

    expect(screen.getByRole("combobox")).toHaveFocus();

    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(cellBtn).toHaveFocus();
  });

  it("submits a correct guess, announces it and moves focus to the next open cell", async () => {
    await renderReady();

    // Cell (0, 0): 2010s + JYP -> TWICE is valid
    pick(0, 0, "TWICE");

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    expect(screen.getByText("8 palpites restantes")).toBeInTheDocument();
    expect(screen.getByText("1 de 9 casas certas")).toBeInTheDocument();
    expect(within(screen.getByRole("grid")).getByText("TWICE")).toBeInTheDocument();

    expect(status()).toHaveTextContent("Certa: TWICE.");
    expect(status()).toHaveTextContent("8 palpites restantes. 1 de 9 casas certas.");
    expect(document.querySelector(".game-actions")).toHaveClass("is-correct");
    expect(document.querySelector(".game-actions")).toHaveAttribute("data-feedback", "correct");
    await waitFor(() => expect(cellButton(0, 1)).toHaveFocus());
  });

  it("loads and takes a guess when localStorage throws", async () => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ guessesUsed: 1, cells: {} }));
    throwOnLocalStorage();
    await renderReady();
    pick(0, 0, "TWICE");
    await waitFor(() => expect(screen.getByText("1 de 9 casas certas")).toBeInTheDocument());
    expect(screen.getByText("8 palpites restantes")).toBeInTheDocument();
  });

  it("keeps a solved cell focusable but closed to new guesses", async () => {
    await renderReady();
    pick(0, 0, "TWICE");

    const solved = cellButton(0, 0);
    expect(solved).not.toBeDisabled();
    expect(solved).toHaveAttribute("aria-disabled", "true");
    expect(solved).toHaveAccessibleName(/Certa: TWICE/);

    clock += CELL_GUARD_MS + 1;
    fireEvent.click(solved);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    // The arrow keys walk through the solved cell.
    cellButton(0, 1).focus();
    fireEvent.keyDown(cellButton(0, 1), { key: "ArrowLeft" });
    expect(solved).toHaveFocus();
  });

  it("submits an incorrect guess, announces it and keeps focus on the cell", async () => {
    await renderReady();

    // Cell (0, 0): 2010s + JYP -> SHINee is invalid (SM)
    pick(0, 0, "SHINee");

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    expect(screen.getByText("8 palpites restantes")).toBeInTheDocument();
    expect(screen.getByText("0 de 9 casas certas")).toBeInTheDocument();
    expect(within(screen.getByRole("grid")).getByText("SHINee")).toBeInTheDocument();

    expect(status()).toHaveTextContent(
      "Não aceita: SHINee. Não cumpre “Formado nos anos 2010” nem “JYP Entertainment”. Sem fonte registrada aqui. Veja a FAQ. 8 palpites restantes. 0 de 9 casas certas.",
    );
    expect(document.querySelector(".game-actions")).toHaveClass("is-incorrect");
    expect(document.querySelector(".game-actions")).toHaveAttribute("data-feedback", "incorrect");
    await waitFor(() => expect(cellButton(0, 0)).toHaveFocus());
    expect(cellButton(0, 0)).toHaveAttribute("aria-disabled", "false");
  });

  it("ignores a tap on the board right after a guess closes the picker", async () => {
    await renderReady();

    tap(cellButton(0, 0));
    fireEvent.click(within(screen.getByRole("dialog")).getByText("TWICE"));

    // The second tap of a double tap lands on the cell under the list.
    clock += CELL_GUARD_MS - 1;
    tap(cellButton(1, 1));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();

    clock += 2;
    tap(cellButton(1, 1));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("opens the focused cell from the keyboard right after a guess", async () => {
    await renderReady();

    tap(cellButton(0, 0));
    fireEvent.click(within(screen.getByRole("dialog")).getByText("SHINee"));
    await waitFor(() => expect(cellButton(0, 0)).toHaveFocus());

    // Enter on a button fires a click with detail 0, inside the guard time.
    fireEvent.click(cellButton(0, 0), { detail: 0 });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("does not open a cell on a held Enter", async () => {
    await renderReady();

    const held = new KeyboardEvent("keydown", { key: "Enter", repeat: true, bubbles: true, cancelable: true });
    cellButton(1, 1).dispatchEvent(held);
    expect(held.defaultPrevented).toBe(true);
  });

  it("enforces uniqueness: forbids using already chosen group in another cell", async () => {
    await renderReady();

    // Cell (0, 0): choose TWICE (correct)
    pick(0, 0, "TWICE");

    await waitFor(() => {
      expect(screen.getByText("1 de 9 casas certas")).toBeInTheDocument();
    });

    // Cell (0, 1): try to pick TWICE again
    pick(0, 1, "TWICE");

    // Should NOT close dialog and should display uniqueness error
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("TWICE: este grupo já está em outra casa.");
    expect(screen.getByText("8 palpites restantes")).toBeInTheDocument();
  });

  it("does not charge a group already refused in the same cell", async () => {
    await renderReady();
    pick(0, 0, "SHINee");
    expect(screen.getByText("8 palpites restantes")).toBeInTheDocument();

    pick(0, 0, "SHINee");

    // The picker closes on the same cell and the bar says nothing was spent.
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(status()).toHaveTextContent("Já tentado aqui: SHINee. Nenhum palpite gasto.");
    expect(screen.getByText("8 palpites restantes")).toBeInTheDocument();
    expect(cellButton(0, 0)).toHaveFocus();
    expect(document.querySelector(".grid-actions")).not.toHaveClass("is-incorrect");
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).guessesUsed).toBe(1);

    // The picker marks the group as tried in this cell, in words.
    clock += CELL_GUARD_MS + 1;
    tap(cellButton(0, 0));
    const option = within(screen.getByRole("dialog")).getByRole("option", { name: /SHINee/ });
    expect(option).toHaveTextContent("Já tentado aqui");
    expect(option).toHaveAttribute("aria-disabled", "true");
  });

  it("still charges a group refused in another cell", async () => {
    await renderReady();
    pick(0, 0, "SHINee");
    pick(0, 1, "SHINee");
    expect(screen.getByText("7 palpites restantes")).toBeInTheDocument();
    expect(status()).toHaveTextContent("Não aceita: SHINee.");
  });

  it("sends nothing on Enter with an empty search", async () => {
    await renderReady();
    tap(cellButton(0, 0));
    const search = within(screen.getByRole("dialog")).getByRole("combobox");
    fireEvent.keyDown(search, { key: "Enter" });

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("9 palpites restantes")).toBeInTheDocument();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it("treats the last wrong group of an older save as tried", async () => {
    const cells = emptyCells();
    // Saved before triedIds existed.
    cells["1,1"] = { solved: false, failed: true, lastAttemptId: "Q494217" };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ guessesUsed: 1, cells }));

    await renderReady();
    expect(screen.getByText("8 palpites restantes")).toBeInTheDocument();
    pick(1, 1, "EXO");

    expect(status()).toHaveTextContent("Já tentado aqui: EXO.");
    expect(screen.getByText("8 palpites restantes")).toBeInTheDocument();
  });

  it("restores every group tried in a cell", async () => {
    const cells = emptyCells();
    cells["1,1"] = { solved: false, failed: true, lastAttemptId: "Q494217", triedIds: ["Q21461452", "Q494217"] };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ guessesUsed: 2, cells }));

    await renderReady();
    expect(screen.getByText("7 palpites restantes")).toBeInTheDocument();
    pick(1, 1, "TWICE");

    expect(status()).toHaveTextContent("Já tentado aqui: TWICE.");
    expect(screen.getByText("7 palpites restantes")).toBeInTheDocument();
  });

  it.each([
    ["a group outside the pool", { triedIds: ["Q999999999"] }, 2],
    ["something other than a list", { triedIds: "Q494217" }, 2],
    ["more groups than guesses", { triedIds: ["Q21461452", "Q494217"] }, 1],
  ])("drops a save whose tried groups name %s", async (_, extra, guessesUsed) => {
    const cells: Record<string, unknown> = emptyCells();
    cells["1,1"] = { solved: false, failed: true, lastAttemptId: "Q494217", ...extra };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ guessesUsed, cells }));

    await renderReady();

    expect(screen.getByText("9 palpites restantes")).toBeInTheDocument();
    expect(cellButton(1, 1)).toHaveAccessibleName(/Vazia/);
  });

  it("counts giving up after five solved cells as a loss", async () => {
    await renderReady();
    for (const [row, col, name] of WIN_PATH.slice(0, 5)) pick(row, col, name);
    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desistir" }));
    await waitFor(() => expect(loadPlayerStats().games.grid.played).toBe(1));
    expect(loadPlayerStats().games.grid.won).toBe(0);
  });

  it("finishes game when all 9 guesses are consumed and focuses the result title", async () => {
    await renderReady();

    // Nine different wrong groups in one cell.
    for (const name of ["EXO", ...WRONG_IN_TOP_ROW.slice(1)]) pick(0, 0, name);

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ })).toBeInTheDocument();
    });

    const title = screen.getByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ });
    // The verdict of the last guess opens the summary.
    expect(title).toHaveAccessibleDescription(
      "Não aceita: SHINee. Não cumpre “Formado nos anos 2010” nem “JYP Entertainment”. 0 de 9 casas certas com 9 palpites",
    );
    await waitFor(() => expect(title).toHaveFocus());
    // The result sits in the action bar, and the kicker of the intro is not repeated.
    expect(title.closest(".game-actions")).not.toBeNull();
    expect(screen.queryByText(ptMessages.gridEyebrow)).not.toBeInTheDocument();
    // The finished board stays on screen.
    expect(screen.getByRole("grid")).toBeInTheDocument();
    expect(cellButton(1, 1)).toHaveAttribute("aria-disabled", "true");

    const stats = loadPlayerStats().games.grid;
    expect(stats.played).toBe(1);
    expect(stats.won).toBe(0);
  });

  it("wins with nine right groups and counts the game once", async () => {
    await renderReady();

    for (const [row, col, name] of WIN_PATH) pick(row, col, name);

    await waitFor(() => expect(screen.getByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ })).toHaveFocus());
    expect(screen.getByText("Certa: BLACKPINK. 9 de 9 casas certas com 9 palpites")).toBeInTheDocument();
    expect(loadPlayerStats().games.grid).toMatchObject({ played: 1, won: 1 });
  });

  it("saves the board after each guess", async () => {
    await renderReady();
    pick(0, 0, "TWICE");
    clock += CELL_GUARD_MS + 1;
    pick(1, 1, "TWICE");
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    pick(1, 1, "EXO");

    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)!);
    expect(saved.guessesUsed).toBe(2);
    expect(saved.cells["0,0"]).toMatchObject({ solved: true, entityId: "Q21461452" });
    expect(saved.cells["1,1"]).toEqual({ solved: false, failed: true, lastAttemptId: "Q494217", triedIds: ["Q494217"] });
    expect(saved.cells["0,0"]).not.toHaveProperty("entityName");
  });

  it("does not save an untouched board", async () => {
    await renderReady();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();

    pick(0, 0, "SHINee");
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).guessesUsed).toBe(1);
  });

  it("names the wrong group in the page's language after the language changes", async () => {
    const grid = structuredClone(validGridJson);
    const shinee = grid.candidate_pool.find((c) => c.id === "Q243884")!;
    shinee.names = { "pt-BR": "SHINee (pt)", en: "SHINee (en)" };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("grid-publication.") ? new Response(null, { status: 404 }) : new Response(JSON.stringify(grid))));

    const view = render(<IntersectionGrid locale="pt-BR" messages={ptMessages} />);
    await screen.findByRole("grid");
    pick(0, 0, "SHINee (pt)");
    expect(within(screen.getByRole("grid")).getByText("SHINee (pt)")).toBeInTheDocument();

    const en: Locale = "en";
    view.rerender(<IntersectionGrid locale={en} messages={getMessages(en)} />);
    await waitFor(() => expect(within(screen.getByRole("grid")).getByText("SHINee (en)")).toBeInTheDocument());
    expect(cellButton(0, 0)).toHaveAccessibleName(/Not accepted: you tried SHINee \(en\)/);
    expect(screen.queryByText("SHINee (pt)")).not.toBeInTheDocument();
  });

  it("explains the catalog limit on a refused guess without calling it false or naming the answer", async () => {
    const grid = structuredClone(validGridJson);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("grid-publication.") ? new Response(null, { status: 404 }) : new Response(JSON.stringify(grid))));
    const en: Locale = "en";
    render(<IntersectionGrid locale={en} messages={getMessages(en)} />);
    await screen.findByRole("grid");
    pick(0, 0, "SHINee");

    expect(status()).toHaveTextContent(
      "Not accepted: SHINee. Fits neither “Formed in the 2010s” nor “JYP Entertainment”. No recorded source here. See the FAQ. 8 guesses left. 0 of 9 squares correct.",
    );
    expect(status().textContent).not.toMatch(/wrong|incorrect|false|errada|falsa/i);
    for (const answer of grid.cells[0]!.valid_entity_ids) {
      const name = grid.candidate_pool.find((c) => c.id === answer)!.canonical_name;
      expect(status().textContent).not.toContain(name);
    }
    // The refused guess is spent and stays on the saved board.
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).guessesUsed).toBe(1);
  });

  describe("refused guess names the failed criterion", () => {
    async function renderLocale(locale: Locale) {
      const messages = getMessages(locale);
      render(<IntersectionGrid locale={locale} messages={messages} />);
      await screen.findByRole("grid");
      return messages;
    }

    it.each([
      {
        locale: "pt-BR" as const,
        name: "BLACKPINK",
        expected:
          "Não aceita: BLACKPINK. Cumpre “Formado nos anos 2010”, mas não “JYP Entertainment”. Sem fonte registrada aqui. Veja a FAQ.",
      },
      {
        locale: "en" as const,
        name: "BLACKPINK",
        expected:
          "Not accepted: BLACKPINK. Fits “Formed in the 2010s”, but not “JYP Entertainment”. No recorded source here. See the FAQ.",
      },
    ])("says the row fit and column miss in $locale", async ({ locale, name, expected }) => {
      await renderLocale(locale);
      pick(0, 0, name);
      expect(status()).toHaveAttribute("role", "status");
      expect(status()).toHaveAttribute("aria-live", "polite");
      expect(status()).toHaveTextContent(expected);
      expect(screen.getByText(locale === "pt-BR" ? "8 palpites restantes" : "8 guesses left")).toBeInTheDocument();
    });

    it.each([
      {
        locale: "pt-BR" as const,
        name: "Wonder Girls",
        expected:
          "Não aceita: Wonder Girls. Cumpre “JYP Entertainment”, mas não “Formado nos anos 2010”. Sem fonte registrada aqui. Veja a FAQ.",
      },
      {
        locale: "en" as const,
        name: "Wonder Girls",
        expected:
          "Not accepted: Wonder Girls. Fits “JYP Entertainment”, but not “Formed in the 2010s”. No recorded source here. See the FAQ.",
      },
    ])("says the column fit and row miss in $locale", async ({ locale, name, expected }) => {
      await renderLocale(locale);
      pick(0, 0, name);
      expect(status()).toHaveAttribute("role", "status");
      expect(status()).toHaveAttribute("aria-live", "polite");
      expect(status()).toHaveTextContent(expected);
    });

    it.each([
      {
        locale: "pt-BR" as const,
        name: "SHINee",
        expected:
          "Não aceita: SHINee. Não cumpre “Formado nos anos 2010” nem “JYP Entertainment”. Sem fonte registrada aqui. Veja a FAQ.",
      },
      {
        locale: "en" as const,
        name: "SHINee",
        expected:
          "Not accepted: SHINee. Fits neither “Formed in the 2010s” nor “JYP Entertainment”. No recorded source here. See the FAQ.",
      },
    ])("says both criteria missed in $locale", async ({ locale, name, expected }) => {
      await renderLocale(locale);
      pick(0, 0, name);
      expect(status()).toHaveAttribute("role", "status");
      expect(status()).toHaveAttribute("aria-live", "polite");
      expect(status()).toHaveTextContent(expected);
    });

    it("falls back to the generic refusal on legacy grids when neither union contains the guess", async () => {
      const legacyGrid = {
        ...validGridJson,
        candidate_pool: validGridJson.candidate_pool.map(
          ({ matched_criterion_ids: _ignored, ...rest }) => rest,
        ),
      };
      vi.mocked(globalThis.fetch).mockImplementation(async (input) => {
        const url = String(input);
        if (url.endsWith("grid.daily.json")) {
          return new Response(JSON.stringify(legacyGrid), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("not found", { status: 404 });
      });
      await renderLocale("pt-BR");
      pick(0, 0, "SHINee");
      expect(status()).toHaveTextContent("Não aceita: SHINee. Sem fonte registrada aqui. Veja a FAQ.");
      expect(status().textContent).not.toContain("Não cumpre");
    });
  });

  it("does not add the catalog note to an accepted guess", async () => {
    await renderReady();
    pick(0, 0, "TWICE");
    expect(status().textContent).not.toMatch(/catálogo/i);
  });

  it("drops a save whose wrong group is not in the pool", async () => {
    const cells = emptyCells();
    cells["1,1"] = { solved: false, failed: true, lastAttemptId: "Q999999999" };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ guessesUsed: 1, cells }));

    await renderReady();

    expect(screen.getByText("9 palpites restantes")).toBeInTheDocument();
    expect(cellButton(1, 1)).toHaveAccessibleName(/Vazia/);
  });

  it("restores a game in progress without moving focus", async () => {
    const cells = emptyCells();
    cells["0,0"] = { solved: true, failed: false, entityId: "Q21461452" };
    cells["1,1"] = { solved: false, failed: true, lastAttemptId: "Q494217" };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ guessesUsed: 3, cells }));

    await renderReady();

    expect(screen.getByText("6 palpites restantes")).toBeInTheDocument();
    expect(screen.getByText("1 de 9 casas certas")).toBeInTheDocument();
    expect(cellButton(0, 0)).toHaveAttribute("aria-disabled", "true");
    expect(cellButton(1, 1)).toHaveAccessibleName(/Não aceita: você tentou EXO/);
    expect(document.body).toHaveFocus();
    expect(status()).toHaveTextContent(ptMessages.gridHint);
  });

  it("restores a finished game without stealing focus or counting it again", async () => {
    const cells = emptyCells();
    for (const [row, col] of WIN_PATH.slice(0, 4)) {
      cells[cellKey(row, col)] = { solved: false, failed: true, lastAttemptId: "Q243884" };
    }
    cells["0,0"] = { solved: true, failed: false, entityId: "Q21461452" };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ guessesUsed: 9, cells }));
    markGameMatchRecorded("grid", MATCH_ID);
    const before = loadPlayerStats();

    render(<IntersectionGrid locale="pt-BR" messages={ptMessages} />);

    const title = await screen.findByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ });
    expect(title).toHaveAccessibleDescription("1 de 9 casas certas com 9 palpites");
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(title).not.toHaveFocus();
    expect(document.body).toHaveFocus();
    // DailyNext can save dailySetLines for the day share. Everything else in
    // the stats stays as it was.
    const { dailySetLines: _beforeLines, ...beforeRest } = before;
    const { dailySetLines: _afterLines, ...afterRest } = loadPlayerStats();
    expect(afterRest).toEqual(beforeRest);
  });

  it("drops a save that names a group the cell does not accept", async () => {
    const cells = emptyCells();
    // BLACKPINK is not a JYP group of the 2010s.
    cells["0,0"] = { solved: true, failed: false, entityId: "Q25056705" };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ guessesUsed: 1, cells }));

    await renderReady();

    expect(screen.getByText("9 palpites restantes")).toBeInTheDocument();
    expect(within(screen.getByRole("grid")).queryByText("BLACKPINK")).not.toBeInTheDocument();
  });

  describe("measurement", () => {
    // Grid saves its stats in a child component, whose effects run before the
    // measurement in its parent: the last played date is already overwritten.
    function measure() {
      const gtag = vi.fn<NonNullable<Window["gtag"]>>();
      vi.stubGlobal("gtag", gtag);
      setGameAnalyticsConsent("G-TEST", true);
      vi.useFakeTimers({ toFake: ["Date"] });
      vi.setSystemTime(new Date(`${validGridJson.reference_date}T15:00:00Z`));
      const stats = createInitialPlayerStats();
      stats.games.grid = { played: 4, won: 4, maxStreak: 9, currentStreak: 1, lastPlayedDate: "2026-09-16" };
      savePlayerStats(stats);
      return gtag;
    }

    it("reports a win with the gap from before its own result", async () => {
      const gtag = measure();
      await renderReady();
      WIN_PATH.forEach(([row, col, name]) => pick(row, col, name));
      await waitFor(() => expect(gtag).toHaveBeenCalledTimes(2));
      expect(gtag.mock.calls[1]![1]).toBe("game_complete");
      expect(gtag.mock.calls[1]![2]).toMatchObject({
        game: "grid", daily: "yes", outcome: "win", days_since_last: "1", streak_bucket: "2-3",
      });
    });

    it("reports a give-up", async () => {
      const gtag = measure();
      await renderReady();
      pick(0, 0, "TWICE");
      fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
      fireEvent.click(screen.getByRole("button", { name: "Sim, desistir" }));
      await waitFor(() => expect(gtag).toHaveBeenCalledTimes(2));
      expect(gtag.mock.calls[1]![2]).toMatchObject({ daily: "yes", outcome: "give_up" });
    });
  });

  it("reveals the answers when the player gives up", async () => {
    await renderReady();
    pick(0, 0, "TWICE");

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desistir" }));

    const title = await screen.findByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ });
    expect(title).toHaveAccessibleDescription("1 de 9 casas certas com 1 palpites");
    await waitFor(() => expect(title).toHaveFocus());
    // The answers stay behind "Ver fonte", as in the other games.
    expect(screen.queryByText(ptMessages.gridReviewTitle)).toBeNull();
    clock += RESULT_GUARD_MS + 1;
    fireEvent.click(screen.getByRole("button", { name: ptMessages.viewSource }));
    expect(screen.getByText(ptMessages.gridReviewTitle)).toBeInTheDocument();
    expect(screen.getAllByText(/Respostas aceitas:/)).toHaveLength(9);
    // The board itself names an accepted answer in every unsolved cell.
    const board = screen.getByRole("grid");
    expect(within(board).getByText("EXO")).toBeInTheDocument();
    expect(cellButton(0, 1)).toHaveClass("revealed");
    expect(cellButton(0, 1)).toHaveAccessibleName(/Revelada: EXO/);
    expect(cellButton(0, 0)).toHaveAccessibleName(/Certa: TWICE/);
  });

  it("asks for confirmation before giving up and keeps the board on cancel or Escape", async () => {
    await renderReady();
    pick(0, 0, "TWICE");

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    expect(screen.getByRole("dialog", { name: "Desistir da partida?" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole("grid")).getByText("TWICE")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Desistir da partida?" })).not.toBeInTheDocument();
    expect(screen.getByText("8 palpites restantes")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Desistir da partida?" })).not.toBeInTheDocument();
    expect(screen.getByText("8 palpites restantes")).toBeInTheDocument();
    expect(cellButton(0, 0)).not.toHaveClass("revealed");
  });

  it("shows English give-up confirmation copy on the grid", async () => {
    const enMessages = getMessages("en");
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("grid-publication.") ? new Response(null, { status: 404 }) : new Response(JSON.stringify(validGridJson))));
    render(<IntersectionGrid locale="en" messages={enMessages} />);
    await screen.findByRole("grid");

    fireEvent.click(screen.getByRole("button", { name: "Give up" }));
    expect(screen.getByRole("dialog", { name: "Give up this game?" })).toBeInTheDocument();
    expect(screen.getByText("You will lose your progress in this game.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Give up" })).toBeInTheDocument();
  });

  it("keeps the result after giving up with zero guesses and reloading", async () => {
    const view = await renderReady();
    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desistir" }));
    await screen.findByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ });
    view.unmount();

    // A Response body reads once, so the remount gets a fresh one.
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("grid-publication.") ? new Response(null, { status: 404 }) : new Response(JSON.stringify(validGridJson))));
    render(<IntersectionGrid locale="pt-BR" messages={ptMessages} />);
    await screen.findByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ });
  });

  it("counts a restored finished game that was not counted yet, once", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes("grid-publication.") ? new Response(null, { status: 404 }) : new Response(JSON.stringify(validGridJson))));
    const cells = emptyCells();
    cells["0,0"] = { solved: true, failed: false, entityId: "Q21461452" };
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ guessesUsed: 9, cells }));

    const first = render(<IntersectionGrid locale="pt-BR" messages={ptMessages} />);
    await screen.findByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ });
    await waitFor(() => expect(loadPlayerStats().games.grid.played).toBe(1));
    expect(loadPlayerStats().games.grid.won).toBe(0);
    first.unmount();

    render(<IntersectionGrid locale="pt-BR" messages={ptMessages} />);
    await screen.findByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadPlayerStats().games.grid.played).toBe(1);
  });
});

describe("IntersectionGrid with a grid published before the Formado/Formed wording", () => {
  // Board of 2026-10-26 served on a later day: dated save key (ADR 047).
  const challengeDay = "2026-10-28";
  const legacyKey = `kpop-grid-${legacyGridJson.grid_id}-${challengeDay}`;
  const answer = (legacyGridJson.cells.find((c) => c.row_index === 0 && c.col_index === 0)!).valid_entity_ids[0]!;
  const answerName = legacyGridJson.candidate_pool.find((c) => c.id === answer)!.names;

  async function renderLegacy(locale: Locale) {
    const view = render(<IntersectionGrid locale={locale} messages={getMessages(locale)} />);
    await screen.findByRole("grid");
    return view;
  }

  beforeEach(() => {
    localStorage.clear();
    clock = 1000;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(`${challengeDay}T15:00:00Z`));
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    // Reused by the fallback: the artifact is an earlier day's, as published.
    vi.stubGlobal("fetch", vi.fn(async (url: string) =>
      url.includes("grid-publication.") || url.includes("/next/")
        ? new Response(null, { status: 404 })
        : new Response(JSON.stringify(legacyGridJson))));
  });

  afterEach(() => {
    localStorage.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("shows the decade axes as formation in pt-BR and leaves the other axes alone", async () => {
    await renderLegacy("pt-BR");
    const grid = screen.getByRole("grid");
    expect(within(grid).getByText("Formado nos anos 2000")).toBeInTheDocument();
    expect(within(grid).getByText("Formado nos anos 2010")).toBeInTheDocument();
    expect(within(grid).getAllByText("Formação")).toHaveLength(2);
    expect(within(grid).getByText("5 ou menos integrantes")).toBeInTheDocument();
    for (const agency of ["DSP Media", "JYP Entertainment", "YG Entertainment"]) {
      expect(within(grid).getByText(agency)).toBeInTheDocument();
    }
    expect(grid.textContent).not.toMatch(/Estreou|Estreia/);
    expect(cellButton(0, 0)).toHaveAccessibleName(/DSP Media.*Formado nos anos 2000|Formado nos anos 2000.*DSP Media/);
  });

  it("shows the same axes as formation in English", async () => {
    await renderLegacy("en");
    const grid = screen.getByRole("grid");
    expect(within(grid).getByText("Formed in the 2000s")).toBeInTheDocument();
    expect(within(grid).getByText("Formed in the 2010s")).toBeInTheDocument();
    expect(within(grid).getAllByText("Formation")).toHaveLength(2);
    expect(within(grid).getByText("5 or fewer members")).toBeInTheDocument();
    expect(grid.textContent).not.toMatch(/Debuted|Debut/);
  });

  it("keeps the published identity: the save key, the saved answers and a reload", async () => {
    const first = await renderLegacy("pt-BR");
    pick(0, 0, answerName["pt-BR"]);

    expect(localStorage.getItem(`kpop-grid-${validGridJson.grid_id}`)).toBeNull();
    const saved = JSON.parse(localStorage.getItem(legacyKey)!);
    expect(saved.cells["0,0"]).toMatchObject({ solved: true, entityId: answer });
    expect(JSON.stringify(saved)).not.toMatch(/Estreou|Formado/);
    first.unmount();

    await renderLegacy("pt-BR");
    expect(screen.getByText("Formado nos anos 2000")).toBeInTheDocument();
    expect(cellButton(0, 0)).toHaveAccessibleName(new RegExp(answerName["pt-BR"]));
    expect(JSON.parse(localStorage.getItem(legacyKey)!)).toEqual(saved);
  });

  it("restores a save made before the wording changed", async () => {
    localStorage.setItem(legacyKey, JSON.stringify({
      guessesUsed: 1,
      cells: { ...emptyCells(), "0,0": { solved: true, failed: false, entityId: answer } },
    }));
    await renderLegacy("en");
    expect(screen.getByText("8 guesses left")).toBeInTheDocument();
    expect(cellButton(0, 0)).toHaveAccessibleName(new RegExp(answerName.en));
    expect(screen.getByText("Formed in the 2000s")).toBeInTheDocument();
  });
});

/**
 * Integration: publication of 2026-11-13 reuses the board of 2026-11-12
 * (ADR 047). A finished legacy save from the origin day must not restore or
 * count on the reuse day without a new play.
 */
describe("IntersectionGrid reused Grade of 2026-11-13 with a finished origin save", () => {
  const reuseDay = publication13.reference_date;
  const originDay = publication13.grid_reference_date;
  const reusedGrid = reusedGridJson as unknown as IntersectionGridType;
  const originKey = `kpop-grid-${reusedGrid.grid_id}`;
  const reuseKey = `kpop-grid-${reusedGrid.grid_id}-${reuseDay}`;

  function finishedCells(): Record<string, GridCellState> {
    const cells = emptyCells();
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const entityId = reusedGrid.cells[r * 3 + c]!.valid_entity_ids[0];
        cells[cellKey(r, c)] = { solved: true, failed: false, entityId: entityId! };
      }
    }
    return cells;
  }

  function stubReuseFetch() {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes(`grid-publication.${reuseDay}.json`)) {
          return new Response(JSON.stringify(publication13));
        }
        if (url.includes(`grid-publication.${originDay}.json`)) {
          return new Response(
            JSON.stringify({
              ...publication13,
              reference_date: originDay,
              grid_reference_date: originDay,
            }),
          );
        }
        if (url.includes("/next/")) {
          return new Response(null, { status: 404 });
        }
        if (url.includes("grid.daily.json")) {
          return new Response(JSON.stringify(reusedGridJson));
        }
        return new Response(null, { status: 404 });
      }),
    );
  }

  beforeEach(() => {
    localStorage.clear();
    clock = 1000;
    vi.useFakeTimers({ toFake: ["Date"] });
    // São Paulo noon on the reuse day.
    vi.setSystemTime(new Date(`${reuseDay}T15:00:00-03:00`));
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    stubReuseFetch();
  });

  afterEach(() => {
    localStorage.clear();
    setGameAnalyticsConsent("", false);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("opens a fresh board on the reuse day and leaves played and the Grade tab alone", async () => {
    // Finished save under the legacy key from the origin day (12/11).
    localStorage.setItem(originKey, JSON.stringify({ guessesUsed: 9, cells: finishedCells() }));
    recordMatchOnce("grid", `grid-${originDay}`, true, originDay);
    const playedBefore = loadPlayerStats().games.grid.played;
    const streakBefore = loadPlayerStats().overall.currentStreak;
    const statsBefore = JSON.stringify(loadPlayerStats());

    expect(localStorage.getItem(reuseKey)).toBeNull();
    expect(completedDailyGames(reuseDay).has("grid")).toBe(false);

    render(<IntersectionGrid locale="pt-BR" messages={ptMessages} />);

    // Dated key for 13/11 is empty, so the board must open fresh (not restored).
    await waitFor(() => expect(screen.getByRole("grid")).toBeInTheDocument());
    expect(screen.getByText("9 palpites restantes")).toBeInTheDocument();
    expect(screen.getByText("0 de 9 casas certas")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^(Grade completa!|Boa, você preencheu parte!|Dia difícil na grade|Veja o que encaixava)$/ })).not.toBeInTheDocument();

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadPlayerStats().games.grid.played).toBe(playedBefore);
    expect(loadPlayerStats().overall.currentStreak).toBe(streakBefore);
    expect(JSON.stringify(loadPlayerStats())).toBe(statsBefore);
    expect(completedDailyGames(reuseDay).has("grid")).toBe(false);
    expect(localStorage.getItem(originKey)).not.toBeNull();
    expect(localStorage.getItem(reuseKey)).toBeNull();
  });
});

describe("nextCellAfterGuess", () => {
  it("keeps an open cell, and skips to the next empty cell after a solved one", () => {
    const cells = emptyCells();
    expect(nextCellAfterGuess(cells, 1, 1)).toEqual({ row: 1, col: 1 });

    cells["1,1"] = { solved: true, failed: false };
    cells["1,2"] = { solved: false, failed: true };
    cells["2,0"] = { solved: true, failed: false };
    expect(nextCellAfterGuess(cells, 1, 1)).toEqual({ row: 2, col: 1 });
  });

  it("falls back to a failed cell, wrapping to the top, and to none when all are solved", () => {
    const cells = emptyCells();
    for (const key of Object.keys(cells)) cells[key] = { solved: true, failed: false };
    cells["0,1"] = { solved: false, failed: true };
    expect(nextCellAfterGuess(cells, 2, 2)).toEqual({ row: 0, col: 1 });

    cells["0,1"] = { solved: true, failed: false };
    expect(nextCellAfterGuess(cells, 2, 2)).toBeNull();
  });
});
