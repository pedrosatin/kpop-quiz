import { act, render, screen, fireEvent, cleanup, waitFor, within } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import validPuzzleJson from "../../tests/fixtures/connections.daily.json";
import { getMessages } from "../../i18n/catalog";
import type { ConnectionsPuzzle } from "../../lib/quiz-types";
import { ConnectionsGame, SUBMIT_GUARD_MS } from "./ConnectionsGame";
import { RESULT_GUARD_MS, generateShareText } from "./ConnectionsResults";
import { loadPlayerStats, markGameMatchRecorded } from "../../lib/player-stats";
import { formatCalendarDate } from "../../lib/format-date";
import { dayAfter, onDay, resetStaleDaily, serveDailyBoard, trackDailyParam } from "../../test/stale-daily";

const puzzle = validPuzzleJson as unknown as ConnectionsPuzzle;
const pt = getMessages("pt-BR");

function labelOf(id: string): string {
  const item = puzzle.items.find((i) => i.id === id)!;
  return item.labels["pt-BR"] || item.canonical_name;
}

function tile(id: string): HTMLElement {
  return screen.getByRole("button", { name: labelOf(id) });
}

function categoryIds(id: string): string[] {
  return puzzle.categories.find((c) => c.id === id)!.item_ids;
}

// Advances the clock past the Submit guard, then sends the four names.
let clock = 1000;
function guess(ids: string[]): void {
  ids.forEach((id) => fireEvent.click(tile(id)));
  clock += SUBMIT_GUARD_MS + 1;
  fireEvent.click(screen.getByRole("button", { name: "Enviar" }));
}

function renderGame() {
  return render(<ConnectionsGame locale="pt-BR" puzzle={puzzle} messages={pt} />);
}

const oneAway = [...categoryIds("cat_jyp").slice(0, 3), categoryIds("cat_sm")[0]!];

describe("ConnectionsGame component integration", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(performance, "now").mockImplementation(() => clock);
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders 16 tiles and controls in pt-BR", () => {
    const messages = getMessages("pt-BR");
    render(<ConnectionsGame locale="pt-BR" puzzle={puzzle} messages={messages} />);

    expect(screen.getByText("4 erros restantes")).toBeInTheDocument();
    expect(screen.getByText("Embaralhar")).toBeInTheDocument();
    expect(screen.getByText("Limpar seleção")).toBeInTheDocument();
    expect(screen.getByText("Enviar")).toBeInTheDocument();

    // Check that TWICE tile exists
    const twiceBtn = screen.getByRole("button", { name: /TWICE/ });
    expect(twiceBtn).toBeInTheDocument();
    expect(twiceBtn).toHaveAttribute("aria-pressed", "false");
  });

  it("names a tile only by its label and leaves the state to aria-pressed", () => {
    const messages = getMessages("pt-BR");
    render(<ConnectionsGame locale="pt-BR" puzzle={puzzle} messages={messages} />);

    const twiceBtn = screen.getByRole("button", { name: /TWICE/ });
    const label = twiceBtn.getAttribute("aria-label");
    expect(label).not.toMatch(/selecionado/);
    fireEvent.click(twiceBtn);
    expect(twiceBtn).toHaveAttribute("aria-label", label);
    expect(twiceBtn).toHaveAttribute("aria-pressed", "true");
  });

  it("renders in English locale when specified", () => {
    const messages = getMessages("en");
    render(<ConnectionsGame locale="en" puzzle={puzzle} messages={messages} />);

    expect(screen.getByText("4 mistakes left")).toBeInTheDocument();
    expect(screen.getByText("Shuffle")).toBeInTheDocument();
    expect(screen.getByText("Clear selection")).toBeInTheDocument();
    expect(screen.getByText("Submit")).toBeInTheDocument();
  });

  it("allows selecting and deselecting tiles via click", () => {
    const messages = getMessages("pt-BR");
    render(<ConnectionsGame locale="pt-BR" puzzle={puzzle} messages={messages} />);

    const twiceBtn = screen.getByRole("button", { name: /TWICE/ });
    expect(twiceBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(twiceBtn);
    expect(twiceBtn).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(twiceBtn);
    expect(twiceBtn).toHaveAttribute("aria-pressed", "false");
  });

  it("deselects all selected items when clicking Desmarcar tudo", () => {
    const messages = getMessages("pt-BR");
    render(<ConnectionsGame locale="pt-BR" puzzle={puzzle} messages={messages} />);

    const twiceBtn = screen.getByRole("button", { name: /TWICE/ });
    const itzyBtn = screen.getByRole("button", { name: /ITZY/ });

    fireEvent.click(twiceBtn);
    fireEvent.click(itzyBtn);
    expect(twiceBtn).toHaveAttribute("aria-pressed", "true");
    expect(itzyBtn).toHaveAttribute("aria-pressed", "true");

    const deselectBtn = screen.getByText("Limpar seleção");
    fireEvent.click(deselectBtn);

    expect(twiceBtn).toHaveAttribute("aria-pressed", "false");
    expect(itzyBtn).toHaveAttribute("aria-pressed", "false");
  });

  it("shows solved category banner when correct 4 items are submitted", () => {
    const messages = getMessages("pt-BR");
    render(<ConnectionsGame locale="pt-BR" puzzle={puzzle} messages={messages} />);

    const twiceBtn = screen.getByRole("button", { name: /TWICE/ });
    const itzyBtn = screen.getByRole("button", { name: /ITZY/ });
    const skzBtn = screen.getByRole("button", { name: /Stray Kids/ });
    const wgBtn = screen.getByRole("button", { name: /Wonder Girls/ });

    fireEvent.click(twiceBtn);
    fireEvent.click(itzyBtn);
    fireEvent.click(skzBtn);
    fireEvent.click(wgBtn);

    const submitBtn = screen.getByText("Enviar");
    fireEvent.click(submitBtn);

    expect(screen.getByText("Grupos da JYP Entertainment")).toBeInTheDocument();
    expect(screen.getByText(/Todos os grupos foram formados e gerenciados pela JYP/)).toBeInTheDocument();
    expect(screen.getByText("TWICE, ITZY, Stray Kids, Wonder Girls")).toBeInTheDocument();
  });

  it("shows proximity banner when guess is one away", () => {
    const messages = getMessages("pt-BR");
    render(<ConnectionsGame locale="pt-BR" puzzle={puzzle} messages={messages} />);

    // 3 JYP + 1 SM
    const twiceBtn = screen.getByRole("button", { name: /TWICE/ });
    const itzyBtn = screen.getByRole("button", { name: /ITZY/ });
    const skzBtn = screen.getByRole("button", { name: /Stray Kids/ });
    const exoBtn = screen.getByRole("button", { name: /EXO/ });

    fireEvent.click(twiceBtn);
    fireEvent.click(itzyBtn);
    fireEvent.click(skzBtn);
    fireEvent.click(exoBtn);

    const submitBtn = screen.getByText("Enviar");
    fireEvent.click(submitBtn);

    expect(screen.getByText("Quase. 3 desses nomes são da mesma categoria.")).toBeInTheDocument();
    expect(screen.getByText("3 erros restantes")).toBeInTheDocument();
  });

  it.each([
    ["missing", new Response("Not Found", { status: 404 })],
    ["invalid", new Response(JSON.stringify({ schema_version: "broken" }))],
  ] as const)("marks a %s daily artifact on its error state", async (kind, response) => {
    // The page tests tell a day published without the game from a broken file
    // by these marks.
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
    render(<ConnectionsGame locale="pt-BR" />);
    const state = await screen.findByTestId("game-missing");
    expect(state).toHaveAttribute("data-error-kind", kind);
    expect(state).toHaveTextContent(kind === "missing" ? pt.artifactMissing : pt.loadError);
    expect(screen.getByTestId("game-retry")).toHaveTextContent(pt.retry);
  });

  it("handles async loading lifecycle when puzzle prop is omitted", async () => {
    const messages = getMessages("pt-BR");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(puzzle))));

    render(<ConnectionsGame locale="pt-BR" />);

    expect(screen.getByText(messages.loading)).toBeInTheDocument();
    // The loading card is as wide as the game card and the intro above it.
    const loadingCard = screen.getByText(messages.loading).closest(".game-card");
    expect(loadingCard).not.toBeNull();
    expect(loadingCard).toHaveClass("game-card--wide");

    const twiceBtn = await screen.findByRole("button", { name: /TWICE/ });
    expect(twiceBtn).toBeInTheDocument();

    for (const item of puzzle.items) {
      const label = item.labels["pt-BR"] || item.canonical_name;
      expect(screen.getByRole("button", { name: new RegExp(label) })).toBeInTheDocument();
    }

    expect(twiceBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(twiceBtn);
    expect(twiceBtn).toHaveAttribute("aria-pressed", "true");
  });

  it("keeps Submit first and primary in the action bar, then Shuffle, Clear and Desistir", () => {
    const { container } = renderGame();
    const bar = container.querySelector(".game-actions")!;
    expect(bar).not.toBeNull();
    const buttons = within(bar as HTMLElement).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["Enviar", "Embaralhar", "Limpar seleção", "Desistir"]);
    expect(buttons.map((b) => b.className)).toEqual(["btn btn-primary", "btn btn-secondary", "btn btn-secondary", "btn btn-tertiary"]);
    // The live region is mounted before the first guess and holds no button.
    const live = bar.querySelector(".game-actions-message")!;
    expect(live).toHaveAttribute("role", "status");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live.querySelector("button")).toBeNull();
    expect(live).toHaveTextContent(pt.connectionsHint);
  });

  it("puts the mistakes, the verdict and the controls in the action bar under the board", () => {
    const { container } = renderGame();
    const card = container.querySelector("#connections")!;
    expect(card).toHaveClass("game-card--wide");
    const layout = card.querySelector(".game-layout")!;
    // Board first, then the bar: reading and Tab order follow the screen.
    const [board, panel, ...rest] = [...layout.children];
    expect(rest).toEqual([]);
    expect(board).toHaveClass("connections-board");
    expect(panel).toHaveClass("game-actions");
    // Mistakes, then the live message, then the controls, in the DOM as on screen.
    const parts = [...panel!.children].map((child) => child.className.split(" ")[0]);
    expect(parts).toEqual(["hud-item", "game-actions-message", "connections-controls"]);
    expect(within(panel as HTMLElement).getByText("4 erros restantes")).toBeInTheDocument();
    // Nothing is left above the board but the hidden heading.
    expect(card.querySelector(".game-hud")).toBeNull();
    const tabOrder = [...card.querySelectorAll<HTMLButtonElement>("button")].filter((b) => !b.disabled);
    expect(tabOrder.at(-1)).toHaveTextContent("Desistir");
    expect(tabOrder.slice(0, 16).every((b) => b.classList.contains("connections-tile"))).toBe(true);
  });

  it("keeps one live region for the verdict, the same node from the first guess to the result", () => {
    const { container } = renderGame();
    const statuses = () => container.querySelectorAll("[role='status']");
    expect(statuses()).toHaveLength(1);
    const live = statuses()[0]!;
    expect(live.closest(".game-actions")).not.toBeNull();

    guess(oneAway);
    expect(statuses()).toHaveLength(1);
    expect(statuses()[0]).toBe(live);
    expect(live).toHaveTextContent(pt.connectionsOneAway);

    fireEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));
    for (const category of puzzle.categories) guess(category.item_ids);
    expect(screen.getByRole("heading", { level: 2, name: "Quatro conexões!" })).toBeInTheDocument();
    expect(statuses()).toHaveLength(1);
    expect(statuses()[0]).toBe(live);
    // The result sits in the same panel, after the live region.
    const result = container.querySelector(".connections-result")!;
    expect(result.parentElement).toBe(live.parentElement);
    expect(live.compareDocumentPosition(result) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(result as HTMLElement).getByRole("button", { name: pt.showSource })).toBeInTheDocument();
  });

  it("reveals every category and the result when the player gives up", () => {
    renderGame();
    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desistir" }));

    expect(screen.getByRole("heading", { level: 2, name: "Veja como se conectam" })).toBeInTheDocument();
    expect(screen.queryByText(pt.connectionsResultSummaryLost)).not.toBeInTheDocument();
    const banners = [...document.querySelectorAll(".connections-banner-title")];
    expect(banners).toHaveLength(puzzle.categories.length);
    for (const category of puzzle.categories) {
      expect(banners.some((banner) => banner.textContent?.includes(category.label["pt-BR"]))).toBe(true);
    }
    fireEvent.click(screen.getByRole("button", { name: pt.showSource }));
    const panel = document.getElementById(screen.getByRole("button", { name: pt.hideSource }).getAttribute("aria-controls")!)!;
    for (const category of puzzle.categories) {
      expect(within(panel).getByRole("heading", { level: 3, name: category.label["pt-BR"] })).toBeInTheDocument();
    }
    // No tiles left to play.
    expect(document.querySelectorAll(".connections-grid .connections-tile")).toHaveLength(0);
  });

  it("keeps the lost result after giving up and reloading", () => {
    const view = renderGame();
    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desistir" }));
    expect(screen.getByRole("heading", { level: 2, name: /^(Veja como se conectam|Dia difícil nas conexões|Você fez conexões!)$/ })).toBeInTheDocument();
    view.unmount();

    renderGame();
    expect(screen.getByRole("heading", { level: 2, name: /^(Veja como se conectam|Dia difícil nas conexões|Você fez conexões!)$/ })).toBeInTheDocument();
    expect(document.querySelectorAll(".connections-grid .connections-tile")).toHaveLength(0);
  });

  it("asks for confirmation before giving up and keeps the board on cancel or Escape", () => {
    renderGame();
    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    expect(screen.getByRole("dialog", { name: "Desistir da partida?" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 2, name: /^(Veja como se conectam|Dia difícil nas conexões|Você fez conexões!)$/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Desistir da partida?" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desistir" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Desistir da partida?" })).not.toBeInTheDocument();
    expect(document.querySelectorAll(".connections-grid .connections-tile").length).toBeGreaterThan(0);
  });

  it("shows English give-up confirmation copy on connections", () => {
    const en = getMessages("en");
    render(<ConnectionsGame locale="en" puzzle={puzzle} messages={en} />);
    fireEvent.click(screen.getByRole("button", { name: "Give up" }));
    expect(screen.getByRole("dialog", { name: "Give up this game?" })).toBeInTheDocument();
    expect(screen.getByText("You will lose your progress in this game.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Give up" })).toBeInTheDocument();
  });

  it("shows a wrong guess in the bar's live region and leaves the board as it was", () => {
    const { container } = renderGame();
    const board = container.querySelector(".connections-board")!;
    const tilesBefore = [...board.querySelectorAll(".connections-tile")];
    const boardBefore = board.previousElementSibling;

    guess(oneAway);

    const live = container.querySelector(".game-actions-message")!;
    expect(live).toHaveTextContent(pt.connectionsOneAway);
    // Nothing was inserted above the board, and the same tiles keep their order.
    expect(board.previousElementSibling).toBe(boardBefore);
    expect(container.querySelector(".alert-warning")).toBeNull();
    expect([...board.querySelectorAll(".connections-tile")]).toEqual(tilesBefore);
    expect(board.nextElementSibling).toHaveClass("game-actions");
    expect(container.querySelector(".game-actions")).toHaveClass("is-incorrect");
    expect(container.querySelector(".game-actions")).toHaveAttribute("data-feedback", "incorrect");

    // A guess that is not one away says so in text too.
    fireEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));
    guess([categoryIds("cat_jyp")[0]!, categoryIds("cat_sm")[0]!, categoryIds("cat_yg")[0]!, categoryIds("cat_debut_2020s")[0]!]);
    expect(live).toHaveTextContent(pt.connectionsWrong);
    expect(screen.getByText("2 erros restantes")).toBeInTheDocument();
  });

  it("clears the verdict when the player picks a tile again", () => {
    const { container } = renderGame();
    guess(oneAway);
    fireEvent.click(tile(oneAway[3]!));
    const live = container.querySelector(".game-actions-message")!;
    expect(live).toHaveTextContent(pt.connectionsHint);
    expect(container.querySelector(".game-actions")).not.toHaveClass("is-incorrect");
  });

  it("moves focus to the first tile left after a solved category", () => {
    const { container } = renderGame();
    guess(categoryIds("cat_jyp"));
    const first = container.querySelector(".connections-grid .connections-tile");
    expect(first).not.toBeNull();
    expect(document.activeElement).toBe(first);
    expect(document.activeElement).not.toBe(document.body);
    expect(container.querySelector(".game-actions-message")).toHaveTextContent(
      pt.connectionsSolved("Grupos da JYP Entertainment"),
    );
  });

  it("moves focus to the first tile after Clear, which disables itself", () => {
    const { container } = renderGame();
    fireEvent.click(tile(oneAway[0]!));
    fireEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));
    expect(document.activeElement).toBe(container.querySelector(".connections-grid .connections-tile"));
  });

  it("ignores a second Submit inside the guard and a held Enter", () => {
    const { container } = renderGame();
    oneAway.forEach((id) => fireEvent.click(tile(id)));
    const submit = screen.getByRole("button", { name: "Enviar" });
    clock += SUBMIT_GUARD_MS + 1;
    fireEvent.click(submit);
    clock += SUBMIT_GUARD_MS - 1;
    fireEvent.click(submit);
    // Still the verdict of the first guess, and one mistake only.
    expect(container.querySelector(".game-actions-message")).toHaveTextContent(pt.connectionsOneAway);
    expect(screen.getByText("3 erros restantes")).toBeInTheDocument();

    const notPrevented = fireEvent.keyDown(submit, { key: "Enter", repeat: true });
    expect(notPrevented).toBe(false);

    // After the guard, the same four names count as already tried.
    clock += 2;
    fireEvent.click(submit);
    expect(container.querySelector(".game-actions-message")).toHaveTextContent(pt.connectionsAlreadyGuessed);
    expect(screen.getByText("3 erros restantes")).toBeInTheDocument();
  });

  it("puts the result in the bar and focuses its title when the game ends in this visit", () => {
    const { container } = renderGame();
    guess(puzzle.categories[0]!.item_ids);
    expect(container.querySelector(".game-actions.is-correct")).toHaveAttribute("data-feedback", "correct");
    for (const category of puzzle.categories.slice(1)) guess(category.item_ids);

    const bar = container.querySelector(".game-actions")!;
    expect(bar).toHaveClass("is-correct");
    const title = within(bar as HTMLElement).getByRole("heading", { level: 2, name: "Quatro conexões!" });
    expect(title).toHaveAttribute("data-feedback", "result");
    expect(bar).not.toHaveAttribute("data-feedback");
    expect(document.activeElement).toBe(title);
    expect(within(bar as HTMLElement).getByRole("button", { name: pt.copyResult })).toBeInTheDocument();
    expect(container.querySelector(".connections-controls")).toBeNull();
    // No dialog: the result is part of the page.
    expect(container.querySelector("[role='dialog']")).toBeNull();
  });

  it("vibrates per solved category and at the finish, then stays quiet on restore", () => {
    const vibrate = vi.fn<Navigator["vibrate"]>(() => true);
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { vibrate }));
    try {
      const { unmount } = renderGame();
      for (const [index, category] of puzzle.categories.entries()) {
        guess(category.item_ids);
        const finished = index === puzzle.categories.length - 1;
        expect(vibrate).toHaveBeenCalledTimes(index + 1 + Number(finished));
      }
      expect(vibrate.mock.calls).toEqual(Array(5).fill([15]));

      unmount();
      renderGame();
      expect(screen.getByTestId("game-result")).toBeInTheDocument();
      expect(vibrate).toHaveBeenCalledTimes(5);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("focuses the result title after a loss too", () => {
    const { container } = renderGame();
    const [a0, a1, a2] = categoryIds("cat_jyp");
    for (const other of categoryIds("cat_sm")) {
      if (container.querySelector(".connections-controls")) {
        fireEvent.click(screen.getByRole("button", { name: "Limpar seleção" }));
      }
      guess([a0!, a1!, a2!, other]);
    }
    const title = screen.getByRole("heading", { level: 2, name: /^(Veja como se conectam|Dia difícil nas conexões|Você fez conexões!)$/ });
    expect(document.activeElement).toBe(title);
    expect(container.querySelector(".game-actions")).toHaveClass("is-incorrect");
    // The last "one away" does not stay on screen next to the result.
    expect(container.querySelector(".game-actions-message")).not.toHaveTextContent(pt.connectionsOneAway);
  });

  it("restores a finished game without moving focus", () => {
    localStorage.setItem(
      `kpop-connections-${puzzle.puzzle_id}`,
      JSON.stringify({
        solvedCategoryIds: puzzle.categories.map((c) => c.id),
        mistakesRemaining: 4,
        guessHistory: puzzle.categories.map((c) => c.item_ids),
        gameStatus: "won",
        boardItemIds: [],
      }),
    );
    renderGame();
    expect(screen.getByRole("heading", { level: 2, name: "Quatro conexões!" })).toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);
  });

  it("restores a game in progress without moving focus", () => {
    const rest = puzzle.items.map((i) => i.id).filter((id) => !categoryIds("cat_jyp").includes(id));
    localStorage.setItem(
      `kpop-connections-${puzzle.puzzle_id}`,
      JSON.stringify({
        solvedCategoryIds: ["cat_jyp"],
        mistakesRemaining: 3,
        guessHistory: [oneAway, categoryIds("cat_jyp")],
        gameStatus: "in_progress",
        boardItemIds: rest,
      }),
    );
    renderGame();
    expect(document.querySelectorAll('.connections-tile[aria-pressed="false"]')).toHaveLength(12);
    expect(document.activeElement).toBe(document.body);
  });

  it("ends with the countdown and the next daily game instead of Play again", () => {
    renderGame();
    for (const category of puzzle.categories) guess(category.item_ids);
    const result = screen.getByTestId("game-result");
    expect(within(result).queryByRole("button", { name: "Jogar novamente" })).toBeNull();
    expect(within(result).getByText(/^Novo desafio em \d{2}:\d{2}:\d{2}$/)).toHaveAttribute("aria-live", "off");
    expect(within(result).getByRole("link", { name: /Próximo: Quiz/ })).toHaveAttribute("href", "/pt-br/?theme=daily");
  });

  it("shows each category's explanation and source behind Ver fonte", () => {
    renderGame();
    for (const category of puzzle.categories) guess(category.item_ids);
    const toggle = screen.getByRole("button", { name: pt.showSource });
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(panel).not.toBeVisible();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle).toHaveTextContent(pt.hideSource);
    expect(panel).toBeVisible();
    for (const category of puzzle.categories) {
      expect(within(panel).getByRole("heading", { level: 3, name: category.label["pt-BR"] })).toBeInTheDocument();
      expect(within(panel).getByText(category.explanation["pt-BR"])).toBeInTheDocument();
      const link = within(panel).getAllByRole("link").find((a) => a.getAttribute("href") === category.evidence[0]!.source_url);
      expect(link).toBeDefined();
    }
  });

  it("names a Wikipedia source by site and language in Portuguese", () => {
    const [first, ...rest] = puzzle.categories;
    const url = "https://en.wikipedia.org/w/index.php?curid=1&oldid=42";
    const wikipedia = { ...puzzle, categories: [{ ...first!, evidence: [{ ...first!.evidence[0]!, revision_id: 42, source_url: url }] }, ...rest] };
    render(<ConnectionsGame locale="pt-BR" puzzle={wikipedia} messages={pt} />);
    for (const category of wikipedia.categories) guess(category.item_ids);
    fireEvent.click(screen.getByRole("button", { name: pt.showSource }));
    const link = screen.getByRole("link", { name: /^Abrir fonte · Wikipédia em inglês · / });
    const line = link.closest("li")!;
    expect(line.textContent).toMatch(/Wikipédia em inglês\./);
    expect(line).toHaveTextContent("revisão 42 · CC BY-SA 4.0");
    expect(link).toHaveAttribute("title", "42");
    expect(line.textContent).not.toContain("Wikipedia,");
  });

  it("does not count a restored game whose finish was already recorded", () => {
    markGameMatchRecorded("connections", `connections-${puzzle.puzzle_id}`);
    localStorage.setItem(
      `kpop-connections-${puzzle.puzzle_id}`,
      JSON.stringify({
        solvedCategoryIds: puzzle.categories.map((c) => c.id),
        mistakesRemaining: 4,
        guessHistory: puzzle.categories.map((c) => c.item_ids),
        gameStatus: "won",
        boardItemIds: [],
      }),
    );
    renderGame();
    expect(screen.getByRole("heading", { level: 2, name: "Quatro conexões!" })).toBeInTheDocument();
    expect(loadPlayerStats().games.connections?.played ?? 0).toBe(0);
  });

  it("hides the mistakes line visually at the end and keeps it for screen readers", () => {
    renderGame();
    const line = screen.getByText("4 erros restantes").closest(".mistakes-remaining")!;
    expect(line).not.toHaveClass("visually-hidden");
    for (const category of puzzle.categories) guess(category.item_ids);
    expect(screen.getByRole("heading", { level: 2, name: "Quatro conexões!" })).toBeInTheDocument();
    const after = screen.getByText("4 erros restantes").closest(".mistakes-remaining")!;
    // The shared utility class, not a copy of its rules.
    expect(after).toHaveClass("visually-hidden");
    expect(after).toHaveAttribute("aria-live", "polite");
    expect(after.closest(".game-actions")).not.toBeNull();
  });

  it("counts a game finished in this visit once", () => {
    renderGame();
    for (const category of puzzle.categories) guess(category.item_ids);
    expect(loadPlayerStats().games.connections?.played).toBe(1);
  });

  // 2026-10-19: the date's board was republished after players finished it.
  it("shows the day as done on a board republished for the same date and does not count it again", () => {
    const view = renderGame();
    for (const category of puzzle.categories) guess(category.item_ids);
    const before = loadPlayerStats();
    expect(before.games.connections).toMatchObject({ played: 1, won: 1, currentStreak: 1 });
    view.unmount();

    const republished = { ...puzzle, puzzle_id: "f".repeat(64) };
    render(<ConnectionsGame locale="pt-BR" puzzle={republished} messages={pt} />);
    expect(screen.getByTestId("daily-done")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: pt.dailyDoneTitle })).toBeInTheDocument();
    expect(document.querySelectorAll(".connections-tile")).toHaveLength(0);
    expect(loadPlayerStats()).toEqual(before);
  });

  it("shows the day as done when the match was counted under the board's earlier key", () => {
    markGameMatchRecorded("connections", `connections-${puzzle.puzzle_id}`);
    renderGame();
    expect(screen.getByTestId("daily-done")).toBeInTheDocument();
    expect(loadPlayerStats().games.connections?.played ?? 0).toBe(0);
  });

  it("starts a republished board clean, without the other board's progress", () => {
    localStorage.setItem(
      `kpop-connections-${puzzle.puzzle_id}`,
      JSON.stringify({
        solvedCategoryIds: [puzzle.categories[0]!.id],
        mistakesRemaining: 2,
        guessHistory: [puzzle.categories[0]!.item_ids],
        gameStatus: "in_progress",
        boardItemIds: puzzle.categories.slice(1).flatMap((c) => c.item_ids),
      }),
    );
    render(<ConnectionsGame locale="pt-BR" puzzle={{ ...puzzle, puzzle_id: "f".repeat(64) }} messages={pt} />);
    expect(document.querySelectorAll(".connections-grid .connections-tile")).toHaveLength(16);
    expect(screen.getByText("4 erros restantes")).toBeInTheDocument();
  });
});

describe("Connections share", () => {
  const original = {
    share: Object.getOwnPropertyDescriptor(navigator, "share"),
    clipboard: Object.getOwnPropertyDescriptor(navigator, "clipboard"),
  };

  function setNavigator(key: "share" | "clipboard", value: unknown) {
    Object.defineProperty(navigator, key, { configurable: true, value });
  }

  // Wins, then presses Share past the result guard and lets the promises settle.
  async function winAndShare() {
    const view = renderGame();
    for (const category of puzzle.categories) guess(category.item_ids);
    clock += RESULT_GUARD_MS;
    await act(async () => {
      fireEvent.click(screen.getByTestId("end-actions-share"));
    });
    return view;
  }

  function liveRegion(container: Element): HTMLElement {
    return container.querySelector<HTMLElement>(".game-actions-message[aria-live='polite']")!;
  }

  const shareText = () =>
    generateShareText({
      puzzle,
      guessHistory: puzzle.categories.map((c) => c.item_ids),
      mistakesRemaining: 4,
      locale: "pt-BR",
      monochrome: false,
    });

  beforeEach(() => {
    localStorage.clear();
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

  it("copies the result and announces it again on a second copy", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    const { container } = await winAndShare();

    expect(writeText).toHaveBeenCalledWith(shareText());
    expect(shareText().endsWith(
      "\nhttps://kpopquiz.online/pt-br/conexoes/?s=connections",
    )).toBe(true);
    const region = liveRegion(container);
    await waitFor(() => expect(region).toHaveTextContent(pt.copiedToClipboard));
    expect(screen.getByRole("button", { name: pt.copiedToClipboard })).toBeInTheDocument();
    expect(container.querySelector("textarea")).toBeNull();

    const first = region.querySelector("p");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: pt.copiedToClipboard }));
    });
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    // A new node in the live region, so screen readers read it again.
    await waitFor(() => {
      const second = region.querySelector("p");
      expect(second).toHaveTextContent(pt.copiedToClipboard);
      expect(second).not.toBe(first);
    });
  });

  it("shows the text to copy by hand and says so when the clipboard refuses", async () => {
    setNavigator("clipboard", { writeText: vi.fn<Clipboard["writeText"]>().mockRejectedValue(new Error("denied")) });
    const { container } = await winAndShare();

    expect(liveRegion(container)).toHaveTextContent(pt.shareFailed);
    const field = screen.getByRole("textbox", { name: pt.shareTextLabel });
    expect(field).toHaveAttribute("readonly");
    expect((field as HTMLTextAreaElement).value).toBe(shareText());
    expect(field).toHaveAccessibleDescription(pt.shareFailed);
    expect(screen.getByRole("button", { name: pt.copyResult })).toBeInTheDocument();
  });

  it("shows the text to copy by hand when there is no clipboard", async () => {
    setNavigator("clipboard", undefined);
    const { container } = await winAndShare();
    expect(liveRegion(container)).toHaveTextContent(pt.shareFailed);
    expect(screen.getByRole("textbox", { name: pt.shareTextLabel })).toBeInTheDocument();
  });

  it("treats a closed share sheet as no error and does not copy", async () => {
    const share = vi.fn<Navigator["share"]>().mockRejectedValue(Object.assign(new Error("closed"), { name: "AbortError" }));
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("share", share);
    setNavigator("clipboard", { writeText });
    const { container } = await winAndShare();

    expect(share).toHaveBeenCalledWith({ text: shareText() });
    expect(writeText).not.toHaveBeenCalled();
    expect(container.querySelector("textarea")).toBeNull();
    expect(liveRegion(container)).toBeEmptyDOMElement();
  });

  it("falls back to the clipboard when the share sheet fails", async () => {
    setNavigator("share", vi.fn().mockRejectedValue(Object.assign(new Error("no"), { name: "NotAllowedError" })));
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    const { container } = await winAndShare();
    await waitFor(() => expect(writeText).toHaveBeenCalled());
    await waitFor(() => expect(liveRegion(container)).toHaveTextContent(pt.copiedToClipboard));
  });

  it("stops the Copied timer when the result goes away", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      setNavigator("clipboard", { writeText: vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined) });
      const { unmount } = await winAndShare();
      expect(vi.getTimerCount()).toBeGreaterThan(0);
      unmount();
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("ConnectionsGame display names", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
  });


  it("keeps the note of homonym tiles and drops the one nobody shares", () => {
    const [a, b, c] = puzzle.items;
    const relabeled: ConnectionsPuzzle = {
      ...puzzle,
      items: puzzle.items.map((item) => {
        if (item.id === a!.id) return { ...item, labels: { ...item.labels, "pt-BR": "Tempest (grupo)" } };
        if (item.id === b!.id) return { ...item, labels: { ...item.labels, "pt-BR": "Tempest (banda)" } };
        if (item.id === c!.id) return { ...item, labels: { ...item.labels, "pt-BR": "Uniq (banda)" } };
        return item;
      }),
    };
    render(<ConnectionsGame locale="pt-BR" puzzle={relabeled} messages={pt} />);

    const names = Array.from(document.querySelectorAll(".connections-tile-text")).map((node) =>
      (node.textContent ?? "").replace(/​/g, ""),
    );
    expect(names).toContain("Tempest (grupo)");
    expect(names).toContain("Tempest (banda)");
    expect(names).toContain("Uniq");
    expect(names).not.toContain("Tempest");
  });
});

describe("Connections board from an earlier day", () => {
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
    render(<ConnectionsGame locale="pt-BR" messages={pt} />);
    await screen.findByRole("button", { name: "Enviar" });
    for (const category of puzzle.categories) guess(category.item_ids);
  }

  it("shows the board's date and counts no daily match when today's is not out", async () => {
    onDay(dayAfter(puzzle.reference_date));
    const daily = trackDailyParam();
    await playLoadedBoard();

    expect(screen.getByTestId("stale-daily-notice")).toHaveTextContent(
      pt.staleDaily(formatCalendarDate(puzzle.reference_date, "pt-BR")),
    );
    expect(loadPlayerStats().games.connections?.played ?? 0).toBe(0);
    await vi.waitFor(() => expect(daily()).toEqual(["no", "no"]));
  });

  it("keeps today's board as the daily challenge", async () => {
    onDay(puzzle.reference_date);
    const daily = trackDailyParam();
    await playLoadedBoard();

    expect(screen.queryByTestId("stale-daily-notice")).toBeNull();
    expect(loadPlayerStats().games.connections?.played).toBe(1);
    await vi.waitFor(() => expect(daily()).toEqual(["yes", "yes"]));
  });
});
