import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { render as mount } from "preact";
import { renderToString } from "preact-render-to-string";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import validPuzzleJson from "../../tests/fixtures/name-guess.daily.json";
import publishedTahiti from "../../tests/fixtures/name-guess.published-tahiti-banda.json";
import type { NameGuessPuzzle } from "../../lib/quiz-types";
import { NameGuessGame } from "./NameGuessGame";
import { RESULT_GUARD_MS, generateShareText } from "./NameGuessResults";
import { getMessages } from "../../i18n/catalog";
import { loadPlayerStats } from "../../lib/player-stats";
import { formatCalendarDate } from "../../lib/format-date";
import { dayAfter, onDay, resetStaleDaily, serveDailyBoard, trackDailyParam } from "../../test/stale-daily";

const puzzle = validPuzzleJson as unknown as NameGuessPuzzle;
const tPt = getMessages("pt-BR").nameGuess;

// The result buttons ignore activation for RESULT_GUARD_MS after they replace
// the keyboard. Tests that click them step this clock past the window first.
let now = 1_000;
function advanceClock(ms = RESULT_GUARD_MS) {
  now += ms;
}

function typeGuess(word: string) {
  for (const char of word) {
    fireEvent.click(screen.getByRole("button", { name: char }));
  }
  fireEvent.click(screen.getByRole("button", { name: tPt.enter }));
}

function liveMessage(): HTMLElement {
  const live = screen.getByRole("region", { name: tPt.title }).querySelector<HTMLElement>(".game-actions .game-actions-message");
  if (!live) throw new Error("action bar live region missing");
  return live;
}

describe("NameGuessGame component", () => {
  beforeEach(() => {
    now = 1_000;
    vi.useRealTimers();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(performance, "now").mockImplementation(() => now);
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders header, attempts remaining, board, and virtual keyboard", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    // The page intro owns the visible title; the game region keeps it as its name.
    expect(screen.getByRole("region", { name: tPt.title })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: tPt.title })).not.toBeInTheDocument();
    expect(screen.getByText(new RegExp(`${tPt.attemptsLeft}: 6/6`))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: tPt.highContrast })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: tPt.enter })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: tPt.backspace })).toBeInTheDocument();
  });

  it("puts the keyboard in the card's action bar, with ENTER and DEL enabled", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const keyboard = screen.getByRole("group", { name: tPt.keyboardAria });
    expect(keyboard.closest(".game-actions")).not.toBeNull();
    expect(keyboard.closest(".game-hud")).toBeNull();
    for (const name of [tPt.enter, tPt.backspace, "Q", "P", "M"]) {
      expect(within(keyboard).getByRole("button", { name })).toBeEnabled();
    }

    fireEvent.click(within(keyboard).getByRole("button", { name: "Q" }));
    expect(screen.getByLabelText("Posição 1: letra Q")).toBeInTheDocument();
  });

  it.each([
    ["pt-BR", "Enviar", "Apagar"],
    ["en", "Enter", "Delete"],
  ] as const)("draws ENTER and DEL as icons named %s", (locale, enter, backspace) => {
    render(<NameGuessGame locale={locale} puzzle={puzzle} />);

    for (const name of [enter, backspace]) {
      const key = screen.getByRole("button", { name });
      expect(key).toHaveTextContent(/^$/);
      expect(key.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("puts the high-contrast toggle in the side panel, after the bar and out of the HUD", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const game = screen.getByRole("region", { name: tPt.title });
    const toggle = screen.getByRole("button", { name: tPt.highContrast });
    const side = toggle.closest(".game-layout-side")!;
    expect(side).not.toBeNull();
    expect(game.contains(side)).toBe(true);
    // Not in the sticky bar, so it takes no height from the board on phones.
    expect(toggle.closest(".game-actions")).toBeNull();
    const bar = side.querySelector(".game-actions")!;
    expect(bar.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(game.querySelector(".game-hud button")).toBeNull();
    // A plain button stays in the tab order.
    expect(toggle.tabIndex).toBe(0);
    expect(toggle).not.toBeDisabled();
  });

  it("puts the HUD and the keyboard in a side panel after the board", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const game = screen.getByRole("region", { name: tPt.title });
    expect(game).toHaveClass("game-card--wide");
    const layout = game.querySelector(".game-layout")!;
    // Board first, then the panel: reading and Tab order follow the columns.
    const [play, side, ...rest] = [...layout.children];
    expect(rest).toEqual([]);
    expect(play).toHaveClass("name-guess-play");
    expect(play!.contains(screen.getByRole("region", { name: tPt.boardAria }))).toBe(true);
    expect(side).toHaveClass("game-layout-side");
    expect([...side!.children].map((child) => child.className.split(" ")[0])).toEqual([
      "game-actions",
      "name-guess-options",
    ]);
    // In the bar: the HUD, the live message, then the keyboard.
    const bar = side!.firstElementChild!;
    expect([...bar.children].map((child) => child.className.split(" ")[0])).toEqual([
      "game-hud",
      "game-actions-message",
      "virtual-keyboard",
    ]);
    expect(within(bar as HTMLElement).getByText(new RegExp(`${tPt.attemptsLeft}: 6/6`))).toBeInTheDocument();
  });

  it("keeps the live message in the bar, the same node from the first guess to the result", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const live = liveMessage();
    typeGuess("T");
    expect(liveMessage()).toBe(live);
    expect(live).toHaveTextContent(tPt.notEnoughLetters);

    fireEvent.click(screen.getByRole("button", { name: tPt.backspace }));
    typeGuess("TWICE");
    expect(liveMessage()).toBe(live);
    const title = screen.getByRole("heading", { level: 2, name: "Você acertou!" });
    const result = title.closest(".name-guess-result")!;
    // The result takes the keyboard's place in the same bar, after the live region.
    expect(result.parentElement).toBe(live.parentElement);
    expect(live.compareDocumentPosition(result) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole("group", { name: tPt.keyboardAria })).toBeNull();
    expect(within(result as HTMLElement).getByRole("button", { name: tPt.showSource })).toBeInTheDocument();
  });

  it("restores the high-contrast preference from storage after a reload", () => {
    const first = render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);
    fireEvent.click(screen.getByRole("button", { name: tPt.highContrast }));
    first.unmount();

    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    expect(screen.getByRole("button", { name: tPt.highContrast })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: tPt.title })).toHaveAttribute("data-contrast", "high");
  });

  it("labels the high-contrast toggle in the locale and switches a single attribute on the card", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const game = screen.getByRole("region", { name: tPt.title });
    const toggle = screen.getByRole("button", { name: tPt.highContrast });
    expect(toggle).toHaveTextContent(/^Cores de alto contraste$/);
    expect(game).toHaveAttribute("data-contrast", "normal");
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);

    expect(toggle).toHaveTextContent(/^Cores de alto contraste$/);
    expect(game).toHaveAttribute("data-contrast", "high");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(game.querySelectorAll("[data-contrast], .high-contrast")).toHaveLength(0);
  });

  it("shows high contrast as a quiet switch and give up as a text action, not as tonal buttons", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);
    const toggle = screen.getByRole("button", { name: tPt.highContrast });
    expect(toggle).toHaveClass("btn-tertiary", "name-guess-contrast");
    expect(toggle).not.toHaveClass("btn-secondary");
    const giveUp = screen.getByRole("button", { name: getMessages("pt-BR").giveUp });
    expect(giveUp).toHaveClass("btn-tertiary");
    expect(giveUp).not.toHaveClass("btn-secondary");
    expect(giveUp).not.toHaveClass("btn-sm");
  });

  it("handles virtual keyboard clicks and backspace", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const row1 = screen.getByRole("group", { name: "Palpite 1" });

    fireEvent.click(screen.getByRole("button", { name: "T" }));
    fireEvent.click(screen.getByRole("button", { name: "W" }));
    expect(within(row1).getByLabelText("Posição 1: letra T")).toBeInTheDocument();
    expect(within(row1).getByLabelText("Posição 2: letra W")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: tPt.backspace }));
    expect(within(row1).getByLabelText("Posição 2: vazia")).toBeInTheDocument();
  });

  it("handles physical keyboard inputs", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const row1 = screen.getByRole("group", { name: "Palpite 1" });

    fireEvent.keyDown(window, { key: "a" });
    fireEvent.keyDown(window, { key: "e" });
    expect(within(row1).getByLabelText("Posição 1: letra A")).toBeInTheDocument();
    expect(within(row1).getByLabelText("Posição 2: letra E")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Backspace" });
    expect(within(row1).getByLabelText("Posição 2: vazia")).toBeInTheDocument();
  });

  it("announces a short guess in the action bar live region mounted before the first guess", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const live = liveMessage();
    expect(live).toHaveAttribute("role", "status");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toBeEmptyDOMElement();

    fireEvent.click(screen.getByRole("button", { name: "T" }));
    fireEvent.click(screen.getByRole("button", { name: tPt.enter }));

    // Same node: a region created with its text is often not announced.
    expect(liveMessage()).toBe(live);
    expect(live).toHaveTextContent(tPt.notEnoughLetters);
    expect(live.closest(".name-guess-board")).toBeNull();
    // The buttons stay out of the announcement.
    expect(within(live).queryByRole("button")).toBeNull();
  });

  it("keeps the long invalid-name error available to assistive technology", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    typeGuess("Z".repeat(puzzle.word_length));

    expect(liveMessage()).toHaveTextContent(tPt.notInWordList);
  });

  it("clears the error from the live region once the player types again", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    typeGuess("T");
    expect(liveMessage()).toHaveTextContent(tPt.notEnoughLetters);

    fireEvent.click(screen.getByRole("button", { name: "W" }));
    expect(liveMessage()).toBeEmptyDOMElement();
  });

  it("plays winning game and displays results card with clues and copy", async () => {
    const clipboardSpy = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: { writeText: clipboardSpy },
    });

    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    typeGuess("TWICE");

    expect(screen.getByText("Você acertou!")).toBeInTheDocument();

    // The description, the stats and the source open from the result bar.
    const details = screen.getByRole("button", { name: tPt.showSource });
    expect(details).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(details);
    expect(details).toHaveAttribute("aria-expanded", "true");
    expect(details).toHaveAccessibleName(tPt.hideSource);
    const hints = document.getElementById(details.getAttribute("aria-controls")!);
    expect(hints).toBeVisible();
    expect(within(hints!).getAllByText(/JYP Entertainment/).length).toBeGreaterThanOrEqual(1);
    expect(within(hints!).getAllByText(/2015/).length).toBeGreaterThanOrEqual(1);
    expect(within(hints!).getByRole("link", { name: /^Abrir fonte · Wikidata · / })).toHaveAttribute(
      "href",
      puzzle.target.evidence[0]!.source_url,
    );
    expect(hints).toHaveTextContent("Wikidata, na declaração \"data de criação\".");
    expect(hints).toHaveTextContent("revisão 1234567 · CC0");

    // Click copy results
    advanceClock();
    const copyBtn = screen.getByRole("button", { name: getMessages("pt-BR").copyResult });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(clipboardSpy).toHaveBeenCalled();
    });
  });

  it("shows the source link when the target has no clues", () => {
    const { clues: _clues, ...target } = puzzle.target;
    render(<NameGuessGame locale="pt-BR" puzzle={{ ...puzzle, target }} />);

    typeGuess("TWICE");

    const toggle = screen.getByRole("button", { name: tPt.showSource });
    fireEvent.click(toggle);
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(panel).toBeVisible();
    expect(within(panel).getByRole("link", { name: /^Abrir fonte · Wikidata · / })).toHaveAttribute(
      "href",
      puzzle.target.evidence[0]!.source_url,
    );
    expect(within(panel).queryByText(tPt.formationYear)).not.toBeInTheDocument();
  });

  it("warns before revealing a clue, restores both clues, and still allows a win", async () => {
    const clues = {
      ...puzzle.target.clues,
      hints: [
        {
          text: { "pt-BR": "Grupo formado na década de 2010.", en: "Group formed in the 2010s." },
          evidence: [puzzle.target.evidence[0]!],
        },
        {
          text: { "pt-BR": "Gravadora: JYP Entertainment.", en: "Record label: JYP Entertainment." },
          evidence: [{
            ...puzzle.target.evidence[0]!,
            locator: "claims/P264/Q21480414",
          }],
        },
      ],
    };
    const withHints = { ...puzzle, target: { ...puzzle.target, clues } };
    const round = <NameGuessGame locale="pt-BR" puzzle={withHints} />;
    const request = () => fireEvent.click(screen.getByRole("button", { name: tPt.requestHint }));
    const reveal = () => fireEvent.click(screen.getByRole("button", { name: tPt.revealHint }));
    const key = `kpop_guess_state_${puzzle.puzzle_id}`;
    const view = render(round);

    request();
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription(tPt.hintWarning);
    expect(screen.queryByText(clues.hints[0]!.text["pt-BR"])).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: getMessages("pt-BR").cancel }));
    expect(localStorage.getItem(key)).toBeNull();

    request();
    reveal();
    const first = screen.getByText(clues.hints[0]!.text["pt-BR"]).closest("li")!;
    const citation = clues.hints[0]!.evidence[0]!;
    expect(within(first).getByRole("link")).toHaveAttribute("href", citation.source_url);
    expect(first.querySelector(".source-citation")).toHaveAttribute("data-locator", citation.locator);
    expect(screen.queryByText(clues.hints[1]!.text["pt-BR"])).not.toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(first));
    await waitFor(() => expect(JSON.parse(localStorage.getItem(key)!).hintsUsed).toBe(1));

    view.unmount();
    render(round);
    expect(await screen.findByText(clues.hints[0]!.text["pt-BR"])).toBeVisible();
    request();
    reveal();
    expect(screen.getByText(clues.hints[1]!.text["pt-BR"])).toBeVisible();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByText(clues.hints[1]!.text["pt-BR"]).closest("li")),
    );
    expect(screen.queryByRole("button", { name: tPt.requestHint })).not.toBeInTheDocument();

    typeGuess("TWICE");
    expect(screen.getByRole("heading", { name: "Você acertou!" })).toBeVisible();
    expect(screen.getByText("2 pistas usadas")).toBeVisible();
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    const clipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard");
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
    try {
      advanceClock();
      fireEvent.click(screen.getByTestId("end-actions-share"));
      await waitFor(() => expect(writeText).toHaveBeenCalledWith(expect.stringContaining("2 pistas usadas")));
    } finally {
      if (clipboard) Object.defineProperty(navigator, "clipboard", clipboard);
      else Reflect.deleteProperty(navigator, "clipboard");
    }
  });

  it("paints a saved finished round on its first render, before any effect runs", () => {
    const key = `kpop_guess_state_${puzzle.puzzle_id}`;
    localStorage.setItem(key, JSON.stringify({ guesses: ["AESPA"], feedbacks: [["absent", "absent", "absent", "absent", "absent"]], status: "lost" }));
    const html = renderToString(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);
    expect(html).toContain("Quer ver o nome?");
    expect(html).not.toContain("virtual-keyboard");
  });

  it("does not offer unavailable clues or count them from a stale save", async () => {
    const key = `kpop_guess_state_${puzzle.puzzle_id}`;
    localStorage.setItem(key, JSON.stringify({ guesses: [], feedbacks: [], status: "playing", hintsUsed: 1 }));
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    expect(screen.queryByRole("button", { name: tPt.requestHint })).not.toBeInTheDocument();
    typeGuess("TWICE");
    expect(screen.getByText("Você acertou!")).toBeVisible();
    expect(screen.queryByText(/pistas? usadas?/)).not.toBeInTheDocument();
    await waitFor(() => expect(JSON.parse(localStorage.getItem(key)!).hintsUsed).toBe(0));
  });

  it("reports a single available clue in English without offering a second", () => {
    const t = getMessages("en").nameGuess;
    const hints = [{ text: { "pt-BR": "Gravadora: JYP Entertainment.", en: "Record label: JYP Entertainment." }, evidence: puzzle.target.evidence }];
    const target = { ...puzzle.target, clues: { hints } };
    render(<NameGuessGame locale="en" puzzle={{ ...puzzle, target }} />);

    fireEvent.click(screen.getByRole("button", { name: t.requestHint }));
    fireEvent.click(screen.getByRole("button", { name: t.revealHint }));
    expect(screen.getByText("Record label: JYP Entertainment.")).toBeVisible();
    expect(screen.queryByRole("button", { name: t.requestHint })).not.toBeInTheDocument();
    for (const letter of "TWICE") fireEvent.click(screen.getByRole("button", { name: letter }));
    fireEvent.click(screen.getByRole("button", { name: t.enter }));
    expect(screen.getByText("1 clue used")).toBeVisible();
  });

  it("hides the old birth year mislabeled as a debut on archived artist boards", () => {
    const target = {
      ...puzzle.target,
      entity_type: "person" as const,
      clues: {
        debut_year: 1995,
        description: { "pt-BR": "Em atividade desde 1995.", en: "Active since 1995." },
      },
    };
    render(<NameGuessGame locale="pt-BR" puzzle={{ ...puzzle, target }} />);

    typeGuess("TWICE");
    fireEvent.click(screen.getByRole("button", { name: tPt.showSource }));
    expect(screen.getByText(tPt.artistDescription)).toBeVisible();
    expect(screen.queryByText(/1995/)).not.toBeInTheDocument();
  });

  it("names Wikipedia, not Wikidata, when the source is a Wikipedia revision", () => {
    const locale = "pt-BR";
    const url = "https://en.wikipedia.org/w/index.php?curid=46621949&oldid=1382324617";
    const locator = "wikipedia:en:pageid=46621949:revid=1382324617#extract[192:196]";
    const evidence = [{ ...puzzle.target.evidence[0]!, source_url: url, revision_id: 1382324617, locator }];
    render(<NameGuessGame locale={locale} puzzle={{ ...puzzle, target: { ...puzzle.target, evidence } }} />);

    typeGuess("TWICE");

    const toggle = screen.getByRole("button", { name: getMessages(locale).nameGuess.showSource });
    fireEvent.click(toggle);
    const panel = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    const link = within(panel).getByRole("link", { name: /^Abrir fonte · Wikipédia em inglês · / });
    expect(link).toHaveAttribute("href", url);
    expect(link).toHaveAttribute("title", "1382324617");
    expect(link.closest(".source-citation")).toHaveAttribute("data-locator", locator);
    expect(panel).toHaveTextContent("Wikipédia em inglês, no resumo do artigo.");
    expect(panel).toHaveTextContent("revisão 1382324617 · CC BY-SA 4.0");
    expect(panel.textContent).not.toContain("Wikidata");
  });

  it("hides the toggle when the target has neither clues nor a source", () => {
    const { clues: _clues, ...target } = puzzle.target;
    render(<NameGuessGame locale="pt-BR" puzzle={{ ...puzzle, target: { ...target, evidence: [] } }} />);

    typeGuess("TWICE");

    expect(screen.getByRole("heading", { name: "Você acertou!" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: tPt.showSource })).not.toBeInTheDocument();
  });

  it("shows the error on the board, and announces it from the bar", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    typeGuess("T");

    const live = liveMessage();
    expect(live).toHaveClass("visually-hidden");
    expect(live).toHaveTextContent(tPt.notEnoughLetters);
    const toast = screen.getByRole("region", { name: tPt.title }).querySelector(".name-guess-toast");
    expect(toast).toHaveTextContent(tPt.notEnoughLetters);
    expect(toast).toHaveAttribute("aria-hidden", "true");
    // It sits right after the HUD it covers, never over the rows.
    expect(toast!.closest(".name-guess-play")).not.toBeNull();
    expect(toast!.closest(".game-actions")).toBeNull();
    expect(live.contains(toast)).toBe(false);
  });

  it("does not submit or restart on a physical Enter while the result title or Share has focus", () => {
    const clipboardSpy = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText: clipboardSpy } });
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    typeGuess("TWICE");
    advanceClock();
    const title = screen.getByRole("heading", { name: "Você acertou!" });
    expect(document.activeElement).toBe(title);
    fireEvent.keyDown(window, { key: "Enter" });

    expect(screen.getByRole("heading", { name: "Você acertou!" })).toBeInTheDocument();
    expect(screen.getByText(`${tPt.attemptsLeft}: 5/6`)).toBeInTheDocument();

    const share = screen.getByRole("button", { name: getMessages("pt-BR").copyResult });
    share.focus();
    fireEvent.keyDown(window, { key: "Enter" });
    fireEvent.keyDown(share, { key: "Enter" });

    expect(screen.getByRole("heading", { name: "Você acertou!" })).toBeInTheDocument();
    expect(screen.getByText(`${tPt.attemptsLeft}: 5/6`)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: tPt.keyboardAria })).not.toBeInTheDocument();
  });

  it("replaces the keyboard with the result and focuses the result title", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    typeGuess("TWICE");

    const title = screen.getByRole("heading", { name: "Você acertou!" });
    expect(document.activeElement).toBe(title);
    expect(title).toHaveAttribute("tabindex", "-1");
    expect(screen.queryByRole("group", { name: tPt.keyboardAria })).not.toBeInTheDocument();

    const result = screen.getByRole("region", { name: "Você acertou!" });
    expect(result.closest(".game-actions")).not.toBeNull();
    expect(result.closest(".game-actions")).toHaveClass("is-correct");
    expect(within(result).getByRole("button", { name: getMessages("pt-BR").copyResult })).toBeInTheDocument();
    // The final board stays on the card, above the bar.
    expect(within(screen.getByRole("group", { name: "Palpite 1" })).getByLabelText("Posição 1: letra T, posição certa")).toBeInTheDocument();
  });

  it("focuses the result title after the sixth wrong guess", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    for (const guess of ["AESPA", "ALICE", "ALPHA", "APRIL", "BRAVE", "DREAM"]) {
      typeGuess(guess);
    }

    const title = screen.getByRole("heading", { name: /^(Fica pra próxima|Quer ver o nome\?)$/ });
    expect(document.activeElement).toBe(title);
    expect(title.closest(".game-actions")).toHaveClass("is-incorrect");
  });

  it("waits for the sent row to finish turning before it colors the keys and shows the result", async () => {
    let finishTurn = () => {};
    const turning = new Promise<void>((resolve) => {
      finishTurn = resolve;
    });
    const getAnimations = vi.fn<(this: Element) => Animation[]>(function (this: Element) {
      return this.hasAttribute("data-reveal") ? [{ finished: turning } as unknown as Animation] : [];
    });
    Object.defineProperty(Element.prototype, "getAnimations", { value: getAnimations, configurable: true });
    const vibrate = vi.fn<Navigator["vibrate"]>(() => true);
    Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
    try {
      render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);
      typeGuess("TWICE");

      const cells = within(screen.getByRole("group", { name: "Palpite 1" })).getAllByRole("img");
      expect(cells.map((cell) => cell.style.getPropertyValue("--ng-reveal-delay"))).toEqual(["0ms", "70ms", "130ms", "180ms", "220ms"]);
      expect(cells.every((cell) => cell.hasAttribute("data-reveal") && cell.dataset.reducedMotion === "fade")).toBe(true);
      expect(cells[0]).toHaveAccessibleName("Posição 1: letra T, posição certa");
      expect(screen.getByText(`${tPt.attemptsLeft}: 5/6`)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "T" })).not.toHaveAttribute("data-status");
      expect(screen.queryByTestId("game-result")).not.toBeInTheDocument();
      expect(vibrate).not.toHaveBeenCalled();

      finishTurn();

      const title = await screen.findByRole("heading", { name: "Você acertou!" });
      expect(title).toHaveAttribute("data-feedback", "result");
      await waitFor(() => expect(document.activeElement).toBe(title));
      expect(title.closest(".game-actions")).toHaveClass("is-correct");
      expect(title.closest(".game-actions")).not.toHaveAttribute("data-feedback");
      expect(cells.some((cell) => cell.hasAttribute("data-reveal"))).toBe(false);
      expect(vibrate).toHaveBeenCalledTimes(1);
      expect(vibrate).toHaveBeenCalledWith(15);

      fireEvent.click(screen.getByRole("button", { name: tPt.highContrast }));
      expect(vibrate).toHaveBeenCalledTimes(1);
    } finally {
      Reflect.deleteProperty(Element.prototype, "getAnimations");
      Reflect.deleteProperty(navigator, "vibrate");
    }
  });

  it("does not vibrate, animate the title or turn the rows when a finished game reopens", () => {
    const vibrate = vi.fn<Navigator["vibrate"]>(() => true);
    Object.defineProperty(navigator, "vibrate", { value: vibrate, configurable: true });
    try {
      const first = render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);
      typeGuess("AESPA");
      typeGuess("TWICE");
      expect(vibrate).toHaveBeenCalledTimes(1);
      first.unmount();
      vibrate.mockClear();

      render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

      const title = screen.getByRole("heading", { name: "Você acertou!" });
      expect(title).not.toHaveAttribute("data-feedback");
      expect(document.querySelectorAll("[data-reveal]")).toHaveLength(0);
      expect(vibrate).not.toHaveBeenCalled();
    } finally {
      Reflect.deleteProperty(navigator, "vibrate");
    }
  });

  it("records the daily win", () => {
    onDay(puzzle.reference_date);
    try {
      render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);
      typeGuess("TWICE");

      const stats = loadPlayerStats();
      expect(stats.games["name-guess"].played).toBe(1);
      expect(stats.games["name-guess"].currentStreak).toBe(1);
      expect(stats.overall.lastPlayedDate).toBe(puzzle.reference_date);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reveals the answer when the player gives up", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desistir" }));

    const title = screen.getByRole("heading", { name: /^(Fica pra próxima|Quer ver o nome\?)$/ });
    expect(document.activeElement).toBe(title);
    expect(screen.getByText(tPt.targetWas)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: tPt.keyboardAria })).not.toBeInTheDocument();
  });

  it("keeps the revealed answer after giving up before the first guess and reloading", () => {
    const first = render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desistir" }));
    expect(screen.getByText(tPt.targetWas)).toBeInTheDocument();
    first.unmount();

    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);
    expect(screen.getByText(tPt.targetWas)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: tPt.keyboardAria })).not.toBeInTheDocument();
  });

  it("asks for confirmation before giving up and keeps the board on cancel or Escape", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    expect(screen.getByRole("dialog", { name: "Desistir da partida?" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /^(Fica pra próxima|Quer ver o nome\?)$/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Desistir da partida?" })).not.toBeInTheDocument();
    expect(screen.getByRole("group", { name: tPt.keyboardAria })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Desistir da partida?" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desistir" })).toBeInTheDocument();
  });

  it("shows English give-up confirmation copy on name guess", () => {
    render(<NameGuessGame locale="en" puzzle={puzzle} />);
    fireEvent.click(screen.getByRole("button", { name: "Give up" }));
    expect(screen.getByRole("dialog", { name: "Give up this game?" })).toBeInTheDocument();
    expect(screen.getByText("You will lose your progress in this game.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Give up" })).toBeInTheDocument();
  });

  it("rejects typing the same word twice", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    typeGuess("AESPA");
    typeGuess("AESPA");

    // The toast shows it visibly and the live region announces the same text.
    expect(screen.getAllByText(tPt.alreadyGuessed).length).toBeGreaterThan(0);
    expect(screen.getByText(`${tPt.attemptsLeft}: 5/6`)).toBeInTheDocument();
  });

  it("keeps the guesses counter in the HUD after the game ends", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    typeGuess("AESPA");
    expect(screen.getByText(`${tPt.attemptsLeft}: 5/6`)).toBeInTheDocument();

    typeGuess("TWICE");
    expect(screen.getByText(`${tPt.attemptsLeft}: 4/6`)).toBeInTheDocument();
  });

  it("does not move focus when a finished game is restored from storage", () => {
    const first = render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);
    typeGuess("TWICE");
    first.unmount();
    document.body.focus();

    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    expect(screen.getByRole("heading", { name: "Você acertou!" })).toBeInTheDocument();
    expect(document.activeElement).toBe(document.body);
  });

  it("ignores a tap on the result buttons right after they replace the keyboard", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    typeGuess("TWICE");
    const copy = screen.getByRole("button", { name: getMessages("pt-BR").copyResult });

    fireEvent.click(copy);
    // A held Enter repeats keydown; its default action is canceled.
    expect(fireEvent.keyDown(copy, { key: "Enter", repeat: true })).toBe(false);
    expect(writeText).not.toHaveBeenCalled();

    advanceClock();
    fireEvent.click(copy);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  });

  it("renders localized aria labels when locale is en", () => {
    const tEn = getMessages("en").nameGuess;
    render(<NameGuessGame locale="en" puzzle={puzzle} />);

    expect(screen.getByRole("region", { name: tEn.boardAria })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: tEn.keyboardAria })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: tEn.rowAria(1) })).toBeInTheDocument();
  });

  it("ignores physical keydown events when target is a form input", () => {
    render(
      <div>
        <input type="text" data-testid="form-input" />
        <NameGuessGame locale="pt-BR" puzzle={puzzle} />
      </div>
    );

    const input = screen.getByTestId("form-input");
    const row1 = screen.getByRole("group", { name: "Palpite 1" });

    fireEvent.keyDown(input, { key: "a" });
    expect(within(row1).queryByLabelText("Posição 1: letra A")).not.toBeInTheDocument();
  });

  it("submits a complete row when Enter arrives before the last letter re-renders", async () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    // Plain dispatches skip act(), so no render or effect runs between the keys,
    // like a fast typist pressing the last letter and Enter in the same frame.
    for (const key of ["t", "w", "i", "c", "e", "Enter"]) {
      window.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    }

    await waitFor(() => {
      expect(screen.getByText("Você acertou!")).toBeInTheDocument();
    });
    expect(screen.queryByText(tPt.notEnoughLetters)).not.toBeInTheDocument();
  });

  // The browser turns Enter or Space on a focused button into a click, unless
  // the keydown was canceled; Space clicks on keyup.
  function pressOn(el: HTMLElement, key: "Enter" | " ") {
    el.focus();
    const notCanceled = fireEvent.keyDown(el, { key });
    if (key === " ") fireEvent.keyUp(el, { key });
    if (notCanceled) fireEvent.click(el);
  }

  it("submits the guess on Enter from a focused letter key without typing the letter again", async () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const row1 = screen.getByRole("group", { name: "Palpite 1" });
    for (const key of ["t", "w", "i", "c"]) {
      fireEvent.keyDown(window, { key });
    }

    // Space on the focused key still types its letter, once.
    const keyE = screen.getByRole("button", { name: "E" });
    pressOn(keyE, " ");
    expect(within(row1).getByLabelText("Posição 5: letra E")).toBeInTheDocument();

    pressOn(keyE, "Enter");

    await waitFor(() => {
      expect(screen.getByText("Você acertou!")).toBeInTheDocument();
    });
    expect(screen.queryByText(tPt.notEnoughLetters)).not.toBeInTheDocument();
  });

  it("does not type the focused letter key's letter on Enter in a short row", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const row1 = screen.getByRole("group", { name: "Palpite 1" });
    const keyT = screen.getByRole("button", { name: "T" });
    pressOn(keyT, " ");
    pressOn(keyT, "Enter");
    pressOn(keyT, "Enter");

    // The playtest saw T, T, T here; Enter now submits and the row is too short.
    expect(within(row1).getByLabelText("Posição 1: letra T")).toBeInTheDocument();
    expect(within(row1).getByLabelText("Posição 2: vazia")).toBeInTheDocument();
    expect(liveMessage()).toHaveTextContent(tPt.notEnoughLetters);
  });

  it("lets Enter on the other focused buttons do only the button's action", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const row1 = screen.getByRole("group", { name: "Palpite 1" });
    for (const key of ["t", "w"]) {
      fireEvent.keyDown(window, { key });
    }

    pressOn(screen.getByRole("button", { name: tPt.backspace }), "Enter");
    expect(within(row1).getByLabelText("Posição 1: letra T")).toBeInTheDocument();
    expect(within(row1).getByLabelText("Posição 2: vazia")).toBeInTheDocument();

    // A letter key with a modifier is left to the browser.
    const keyW = screen.getByRole("button", { name: "W" });
    keyW.focus();
    expect(fireEvent.keyDown(keyW, { key: "Enter", ctrlKey: true })).toBe(true);
    expect(liveMessage()).toBeEmptyDOMElement();

    const toggle = screen.getByRole("button", { name: tPt.highContrast });
    pressOn(toggle, "Enter");

    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(liveMessage()).toBeEmptyDOMElement();
    expect(within(row1).getByLabelText("Posição 1: letra T")).toBeInTheDocument();
  });

  it("types the base letter of an accented key and ignores keys with no base letter", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const row1 = screen.getByRole("group", { name: "Palpite 1" });
    // "Pèntagön" lost its accented letters before: PNTAGN.
    for (const key of ["Dead", "È", "ß", "1", "ö", "Process"]) {
      fireEvent.keyDown(window, { key });
    }

    expect(within(row1).getByLabelText("Posição 1: letra E")).toBeInTheDocument();
    expect(within(row1).getByLabelText("Posição 2: letra O")).toBeInTheDocument();
    expect(within(row1).getByLabelText("Posição 3: vazia")).toBeInTheDocument();
  });

  it("leaves keys of an IME composition, Enter included, to the composition", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const row1 = screen.getByRole("group", { name: "Palpite 1" });
    fireEvent.keyDown(window, { key: "a", isComposing: true });
    fireEvent.keyDown(window, { key: "Enter", isComposing: true });

    expect(within(row1).getByLabelText("Posição 1: vazia")).toBeInTheDocument();
    expect(liveMessage()).toBeEmptyDOMElement();
  });

  it("says once that the row is full when a letter is typed past its end", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const full = tPt.tooManyLetters(puzzle.word_length);
    expect(full).toBe(`O nome de hoje tem ${puzzle.word_length} letras.`);
    for (const key of "twice") fireEvent.keyDown(window, { key });
    expect(liveMessage()).toBeEmptyDOMElement();

    fireEvent.keyDown(window, { key: "s" });
    const live = liveMessage();
    expect(live).toHaveTextContent(full);
    const announced = live.firstElementChild;

    // More letters change nothing, so the message is not announced again.
    fireEvent.keyDown(window, { key: "x" });
    fireEvent.click(screen.getByRole("button", { name: "Q" }));
    expect(live.firstElementChild).toBe(announced);
    expect(live.querySelectorAll("p")).toHaveLength(1);

    // A shorter row can fill up and warn again.
    fireEvent.keyDown(window, { key: "Backspace" });
    expect(live).toBeEmptyDOMElement();
    fireEvent.keyDown(window, { key: "e" });
    fireEvent.keyDown(window, { key: "e" });
    expect(live).toHaveTextContent(full);
    expect(within(screen.getByRole("group", { name: "Palpite 1" })).getByLabelText("Posição 5: letra E")).toBeInTheDocument();
  });

  it("says the length of the name in English when the row is full", () => {
    render(<NameGuessGame locale="en" puzzle={puzzle} />);

    for (const key of "twices") fireEvent.keyDown(window, { key });
    const tEn = getMessages("en").nameGuess;
    const live = screen.getByRole("region", { name: tEn.title }).querySelector(".game-actions-message");
    expect(live).toHaveTextContent(`Today's name has ${puzzle.word_length} letters.`);
  });

  it("still types letters from the physical keyboard while a virtual key has focus", () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    const row1 = screen.getByRole("group", { name: "Palpite 1" });
    const keyT = screen.getByRole("button", { name: "T" });
    fireEvent.click(keyT);
    keyT.focus();

    fireEvent.keyDown(keyT, { key: "w" });
    fireEvent.keyDown(keyT, { key: "Backspace" });
    fireEvent.keyDown(keyT, { key: "i" });

    expect(within(row1).getByLabelText("Posição 1: letra T")).toBeInTheDocument();
    expect(within(row1).getByLabelText("Posição 2: letra I")).toBeInTheDocument();
  });

  it("submits with a physical Enter after a click on a virtual key", async () => {
    render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);

    // Browsers focus a clicked button unless its mousedown is canceled.
    const keyT = screen.getByRole("button", { name: "T" });
    if (fireEvent.mouseDown(keyT)) keyT.focus();
    fireEvent.click(keyT);

    for (const key of ["w", "i", "c", "e", "Enter"]) {
      fireEvent.keyDown(document.activeElement ?? window, { key });
    }

    await waitFor(() => {
      expect(screen.getByText("Você acertou!")).toBeInTheDocument();
    });
  });

  it("types a key pressed as soon as the board is on the page", async () => {
    const host = document.body.appendChild(document.createElement("div"));
    try {
      mount(<NameGuessGame locale="pt-BR" puzzle={puzzle} />, host);
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));

      const row1 = within(host).getByRole("group", { name: "Palpite 1" });
      expect(await within(row1).findByLabelText("Posição 1: letra A")).toBeInTheDocument();
    } finally {
      mount(null, host);
      host.remove();
    }
  });

  it("ignores key events already handled elsewhere or pressed with a modifier", () => {
    const claimLetterA = (e: KeyboardEvent) => {
      if (e.key === "a") e.preventDefault();
    };
    document.addEventListener("keydown", claimLetterA);
    try {
      render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);
      const row1 = screen.getByRole("group", { name: "Palpite 1" });

      fireEvent.keyDown(document.body, { key: "a" });
      fireEvent.keyDown(window, { key: "b", ctrlKey: true });
      fireEvent.keyDown(window, { key: "c", metaKey: true });
      fireEvent.keyDown(window, { key: "d", altKey: true });

      expect(within(row1).getByLabelText("Posição 1: vazia")).toBeInTheDocument();
    } finally {
      document.removeEventListener("keydown", claimLetterA);
    }
  });

  it("reserva no carregamento o layout do tabuleiro com o tamanho do nome do dia, fora da árvore de acessibilidade", () => {
    const html = renderToString(
      <NameGuessGame locale="pt-BR" reserve={{ wordLength: 10, maxAttempts: 6, referenceDate: "2026-12-03" }} />,
    );
    const host = document.createElement("div");
    host.innerHTML = html;
    const loading = host.querySelector<HTMLElement>("[aria-busy='true']");
    expect(loading).toHaveClass("name-guess", "name-guess-loading");
    const layout = loading!.querySelector<HTMLElement>(".game-layout");
    expect(layout).toHaveAttribute("aria-hidden", "true");
    expect(layout).toHaveAttribute("inert");
    const board = layout!.querySelector<HTMLElement>(".name-guess-board");
    expect(board?.getAttribute("style")).toContain("--word-length: 10");
    expect(board?.querySelectorAll(".name-guess-row")).toHaveLength(6);
    expect(layout!.textContent).toContain(formatCalendarDate("2026-12-03", "pt-BR"));
    expect(loading!.querySelector(".name-guess-loading-status")?.textContent).toContain(tPt.loading);
  });

  it("reserva o botão de pista só quando o tabuleiro do dia tem pistas", () => {
    const reserve = { wordLength: 5, maxAttempts: 6, referenceDate: "2026-12-03" };
    const without = renderToString(<NameGuessGame locale="pt-BR" reserve={reserve} />);
    const withHints = renderToString(<NameGuessGame locale="pt-BR" reserve={{ ...reserve, hasHints: true }} />);
    expect(without).not.toContain(tPt.requestHint);
    expect(withHints).toContain(tPt.requestHint);
  });

  it("loads puzzle asynchronously via fetch when initial puzzle is omitted", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        // Return a copy so noteDailyBoard does not mark the shared fixture stale for later tests.
        json: async () => structuredClone(puzzle),
      })
    );

    render(<NameGuessGame locale="pt-BR" baseUrl="http://localhost:3000" />);

    expect(screen.getByText(tPt.loading)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByRole("region", { name: tPt.title })).toBeInTheDocument();
    });
  });

  it("shows error and retry button when fetch fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: false,
        status: 404,
      })
    );

    render(<NameGuessGame locale="pt-BR" baseUrl="http://localhost:3000" />);

    await waitFor(() => {
      expect(screen.getByText(tPt.artifactMissing)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: tPt.retry })).toBeInTheDocument();
    });
    expect(screen.getByTestId("game-missing")).toHaveAttribute("data-error-kind", "missing");
    expect(screen.getByTestId("game-retry")).toHaveTextContent(tPt.retry);
  });
});

describe("NameGuess share", () => {
  const original = {
    share: Object.getOwnPropertyDescriptor(navigator, "share"),
    clipboard: Object.getOwnPropertyDescriptor(navigator, "clipboard"),
  };

  function setNavigator(key: "share" | "clipboard", value: unknown) {
    Object.defineProperty(navigator, key, { configurable: true, value });
  }

  // Wins in one guess, then presses Share past the result guard and lets the
  // promises settle.
  async function winAndShare() {
    const view = render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);
    typeGuess("TWICE");
    advanceClock();
    await act(async () => {
      fireEvent.click(screen.getByTestId("end-actions-share"));
    });
    return view;
  }

  const shareText = () =>
    generateShareText({
      puzzle,
      feedbacks: [Array.from({ length: puzzle.word_length }, () => "correct" as const)],
      won: true,
      attempts: 1,
      highContrast: false,
      locale: "pt-BR",
    });

  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(performance, "now").mockImplementation(() => now);
    setNavigator("share", undefined);
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    for (const key of ["share", "clipboard"] as const) {
      const descriptor = original[key];
      if (descriptor) Object.defineProperty(navigator, key, descriptor);
      else Reflect.deleteProperty(navigator, key);
    }
  });

  it("opens the share sheet with the result and does not copy", async () => {
    const share = vi.fn<Navigator["share"]>().mockResolvedValue(undefined);
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("share", share);
    setNavigator("clipboard", { writeText });
    const { container } = await winAndShare();

    expect(share).toHaveBeenCalledWith({ text: shareText() });
    expect(share.mock.calls[0]![0]).not.toHaveProperty("url");
    expect(shareText().split("\n").pop()).toBe(
      "https://kpopquiz.online/pt-br/adivinhe/?s=guess",
    );
    expect(shareText()).toContain("1/6");
    expect(writeText).not.toHaveBeenCalled();
    expect(container.querySelector("textarea")).toBeNull();
    expect(liveMessage()).toBeEmptyDOMElement();
  });

  it("treats a closed share sheet as no error and does not copy", async () => {
    const share = vi.fn<Navigator["share"]>().mockRejectedValue(Object.assign(new Error("closed"), { name: "AbortError" }));
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("share", share);
    setNavigator("clipboard", { writeText });
    const { container } = await winAndShare();

    expect(share).toHaveBeenCalledTimes(1);
    expect(writeText).not.toHaveBeenCalled();
    expect(container.querySelector("textarea")).toBeNull();
    expect(liveMessage()).toBeEmptyDOMElement();
  });

  it("falls back to the clipboard when the share sheet fails", async () => {
    setNavigator("share", vi.fn().mockRejectedValue(Object.assign(new Error("no"), { name: "NotAllowedError" })));
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    await winAndShare();

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(shareText()));
    await waitFor(() => expect(liveMessage()).toHaveTextContent(tPt.copied));
  });

  it("copies the result and announces it again on a second copy", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    setNavigator("clipboard", { writeText });
    const { container } = await winAndShare();

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(shareText()));
    const region = liveMessage();
    expect(region).toHaveAttribute("aria-live", "polite");
    await waitFor(() => expect(region).toHaveTextContent(tPt.copied));
    expect(screen.getByRole("button", { name: tPt.copied })).toBeInTheDocument();
    expect(container.querySelector("textarea")).toBeNull();

    const first = region.querySelector("p");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: tPt.copied }));
    });
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    // A new node in the live region, so screen readers read it again.
    await waitFor(() => {
      const second = region.querySelector("p");
      expect(second).toHaveTextContent(tPt.copied);
      expect(second).not.toBe(first);
    });
  });

  it("shows the text to copy by hand and says so when the clipboard refuses", async () => {
    setNavigator("clipboard", { writeText: vi.fn<Clipboard["writeText"]>().mockRejectedValue(new Error("denied")) });
    await winAndShare();

    expect(liveMessage()).toHaveTextContent(tPt.shareFailed);
    const field = screen.getByRole("textbox", { name: tPt.shareTextLabel });
    expect(field).toHaveAttribute("readonly");
    expect((field as HTMLTextAreaElement).value).toBe(shareText());
    expect(field).toHaveAccessibleDescription(tPt.shareFailed);
    expect(document.querySelector(".end-actions-fallback p")).toHaveTextContent(tPt.shareFailed);
    expect(screen.getByRole("button", { name: getMessages("pt-BR").copyResult })).toBeInTheDocument();

    // Focus or a click selects the whole text.
    const textarea = field as HTMLTextAreaElement;
    textarea.setSelectionRange(0, 0);
    fireEvent.focus(textarea);
    expect(textarea.selectionStart).toBe(0);
    expect(textarea.selectionEnd).toBe(textarea.value.length);
    textarea.setSelectionRange(0, 0);
    fireEvent.click(textarea);
    expect(textarea.selectionEnd).toBe(textarea.value.length);

    // Typing in the field does not reach the game.
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(screen.getByRole("heading", { name: "Você acertou!" })).toBeInTheDocument();
  });

  it("shows the text to copy by hand when there is no clipboard", async () => {
    setNavigator("clipboard", undefined);
    await winAndShare();

    expect(liveMessage()).toHaveTextContent(tPt.shareFailed);
    expect(screen.getByRole("textbox", { name: tPt.shareTextLabel })).toBeInTheDocument();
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

describe("NameGuess revealed answer label", () => {
  beforeEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  function revealed(
    locale: "pt-BR" | "en",
    labels: { "pt-BR": string; en: string },
    canonical = puzzle.target.canonical_name,
    id = puzzle.target.id,
  ) {
    cleanup();
    localStorage.clear(); // a finished round is saved by puzzle id and would skip Give up
    const withLabels: NameGuessPuzzle = {
      ...puzzle,
      target: { ...puzzle.target, id, canonical_name: canonical, labels },
    };
    const messages = getMessages(locale);
    const view = render(<NameGuessGame locale={locale} puzzle={withLabels} />);
    fireEvent.click(screen.getByRole("button", { name: messages.giveUp }));
    fireEvent.click(screen.getByRole("button", { name: messages.giveUpConfirmAction }));
    return { view, name: document.querySelector(".name-guess-target-name")?.textContent };
  }

  it("shows the published note: a lone label is never stripped", () => {
    // Only the target is on screen, so nothing proves the short form unique.
    // Dropping the note here could turn "Tempest (grupo)" into the name of a
    // homonym, so the page shows the label exactly as the artifact publishes it.
    expect(revealed("pt-BR", { "pt-BR": "Tempest (grupo)", en: "Tempest (group)" }, "Tempest").name).toBe(
      "Tempest (grupo)",
    );
    expect(revealed("pt-BR", { "pt-BR": "Tahiti (banda)", en: "Tahiti" }, "Tahiti").name).toBe("Tahiti (banda)");
  });

  it("shows the English label of the page's language", () => {
    expect(revealed("en", { "pt-BR": "Tempest (grupo)", en: "Tempest (group)" }, "Tempest").name).toBe(
      "Tempest (group)",
    );
  });

  it("keeps the published case when it differs from the canonical name", () => {
    expect(revealed("pt-BR", { "pt-BR": "Ateez", en: "ATEEZ" }, "ATEEZ").name).toBe("Ateez");
    expect(revealed("en", { "pt-BR": "Ateez", en: "ATEEZ" }, "ATEEZ").name).toBe("ATEEZ");
    expect(revealed("pt-BR", { "pt-BR": "tripleS", en: "tripleS" }, "TripleS").name).toBe("tripleS");
  });

  it("shows the reviewed SHINee spelling only for that entity and the published label", () => {
    expect(revealed("pt-BR", { "pt-BR": "shinee", en: "SHINee" }, "SHINee", "Q269836").name).toBe("SHINee");
    expect(revealed("pt-BR", { "pt-BR": "shinee", en: "SHINee" }, "SHINee", "Q1").name).toBe("shinee");
  });

  it("falls back to the canonical name when the label is empty", () => {
    expect(revealed("pt-BR", { "pt-BR": "", en: "" }, "TWICE").name).toBe("TWICE");
  });

  it("resumes an artifact published before any label work, under its original save key", () => {
    // Published on 2026-10-24 with the note in its pt-BR label. The save key is
    // its puzzle_id, which this suite pins so a change of identity is caught.
    cleanup();
    localStorage.clear();
    const published = publishedTahiti as unknown as NameGuessPuzzle;
    expect(published.puzzle_id).toBe("8fa3457f09b96aadcd834487966bd0bb9d8f44eaa5a35366cd71441857a290a5");
    localStorage.setItem(
      `kpop_guess_state_${published.puzzle_id}`,
      JSON.stringify({ guesses: [], feedbacks: [], status: "lost", highContrast: false }),
    );
    render(<NameGuessGame locale="pt-BR" puzzle={published} />);
    expect(document.querySelector(".name-guess-target-name")?.textContent).toBe("Tahiti (banda)");
    expect(screen.getByRole("heading", { name: /^(Fica pra próxima|Quer ver o nome\?)$/ })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: tPt.keyboardAria })).not.toBeInTheDocument();
  });
});

describe("NameGuess board from an earlier day", () => {
  beforeEach(() => {
    vi.useRealTimers();
    localStorage.clear();
    serveDailyBoard(puzzle);
  });

  afterEach(() => {
    resetStaleDaily();
    vi.restoreAllMocks();
  });

  async function playLoadedBoard() {
    render(<NameGuessGame locale="pt-BR" />);
    await screen.findByRole("button", { name: tPt.enter });
    typeGuess("TWICE");
  }

  it("shows the board's date and counts no daily match when today's is not out", async () => {
    onDay(dayAfter(puzzle.reference_date));
    const daily = trackDailyParam();
    await playLoadedBoard();

    expect(screen.getByTestId("stale-daily-notice")).toHaveTextContent(
      getMessages("pt-BR").staleDaily(formatCalendarDate(puzzle.reference_date, "pt-BR")),
    );
    expect(loadPlayerStats().games["name-guess"]?.played ?? 0).toBe(0);
    await vi.waitFor(() => expect(daily()).toEqual(["no", "no"]));
  });

  it("keeps today's board as the daily challenge", async () => {
    onDay(puzzle.reference_date);
    const daily = trackDailyParam();
    await playLoadedBoard();

    expect(screen.queryByTestId("stale-daily-notice")).toBeNull();
    expect(loadPlayerStats().games["name-guess"]?.played).toBe(1);
    await vi.waitFor(() => expect(daily()).toEqual(["yes", "yes"]));
  });
});
