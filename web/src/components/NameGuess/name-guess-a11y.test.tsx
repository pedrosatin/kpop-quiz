import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import validPuzzleJson from "../../tests/fixtures/name-guess.daily.json";
import type { NameGuessPuzzle } from "../../lib/quiz-types";
import { NameGuessGame } from "./NameGuessGame";
import { NameGuessResults } from "./NameGuessResults";
import { VirtualKeyboard } from "./VirtualKeyboard";
import { getMessages } from "../../i18n/catalog";
import type { LetterStatus } from "./types";

const puzzle = validPuzzleJson as unknown as NameGuessPuzzle;
const tPt = getMessages("pt-BR").nameGuess;

describe("Automated accessibility audits with axe-core for NameGuess", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("validates NameGuessGame in initial state with zero violations", async () => {
    const { container } = render(<NameGuessGame locale="pt-BR" puzzle={puzzle} />);
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it("validates NameGuessGame with a revealed hint mounted with zero violations", async () => {
    const evidence = puzzle.target.evidence[0]!;
    const withHints: NameGuessPuzzle = {
      ...puzzle,
      target: {
        ...puzzle.target,
        clues: {
          ...puzzle.target.clues,
          hints: [{
            text: { "pt-BR": "Grupo formado na década de 2010.", en: "Group formed in the 2010s." },
            evidence: [evidence],
          }],
        },
      },
    };
    const { container, getByRole } = render(<NameGuessGame locale="pt-BR" puzzle={withHints} />);

    fireEvent.click(getByRole("button", { name: tPt.requestHint }));
    fireEvent.click(getByRole("button", { name: tPt.revealHint }));
    expect(container.querySelector(".name-guess-hint-list li")).not.toBeNull();

    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it("validates NameGuessGame with inputs entered and high contrast toggled with zero violations", async () => {
    const { container, getByRole } = render(
      <NameGuessGame locale="pt-BR" puzzle={puzzle} />
    );

    const highContrastBtn = getByRole("button", { name: /Alto contraste/i });
    fireEvent.click(highContrastBtn);

    fireEvent.click(getByRole("button", { name: "A" }));
    fireEvent.click(getByRole("button", { name: "E" }));
    fireEvent.click(getByRole("button", { name: "S" }));
    fireEvent.click(getByRole("button", { name: "P" }));
    fireEvent.click(getByRole("button", { name: "A" }));

    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it("validates NameGuessGame after guess submission with zero violations", async () => {
    const { container, getByRole } = render(
      <NameGuessGame locale="pt-BR" puzzle={puzzle} />
    );

    fireEvent.click(getByRole("button", { name: "A" }));
    fireEvent.click(getByRole("button", { name: "E" }));
    fireEvent.click(getByRole("button", { name: "S" }));
    fireEvent.click(getByRole("button", { name: "P" }));
    fireEvent.click(getByRole("button", { name: "A" }));
    fireEvent.click(getByRole("button", { name: tPt.enter }));

    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it("validates NameGuessGame with a rejected guess and after the game ends with zero violations", async () => {
    const { container, getByRole } = render(
      <NameGuessGame locale="pt-BR" puzzle={puzzle} />
    );

    fireEvent.click(getByRole("button", { name: "T" }));
    fireEvent.click(getByRole("button", { name: tPt.enter }));
    expect((await axe.run(container)).violations).toEqual([]);

    for (const char of ["W", "I", "C", "E"]) {
      fireEvent.click(getByRole("button", { name: char }));
    }
    fireEvent.click(getByRole("button", { name: tPt.enter }));
    fireEvent.click(getByRole("button", { name: tPt.showSource }));

    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it("validates NameGuessResults in won state with zero violations", async () => {
    const wonFeedbacks: LetterStatus[][] = [
      ["correct", "correct", "correct", "correct", "correct"],
    ];

    const { container } = render(
      <NameGuessResults
        puzzle={puzzle}
        guesses={["TWICE"]}
        feedbacks={wonFeedbacks}
        status="won"
        locale="pt-BR"
        highContrast={false}
        hintsUsed={2}
        t={tPt}
      />
    );
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it("validates NameGuessResults in lost state with zero violations", async () => {
    const lostFeedbacks: LetterStatus[][] = Array.from({ length: 6 }, () => [
      "absent",
      "present",
      "absent",
      "absent",
      "absent",
    ]);

    const { container } = render(
      <NameGuessResults
        puzzle={puzzle}
        guesses={Array(6).fill("AESPA")}
        feedbacks={lostFeedbacks}
        status="lost"
        locale="pt-BR"
        highContrast={true}
        t={tPt}
      />
    );
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it("validates VirtualKeyboard with diverse key statuses with zero violations", async () => {
    const { container } = render(
      <VirtualKeyboard
        keyStatuses={{ T: "correct", W: "present", X: "absent" }}
        onChar={vi.fn<(char: string) => void>()}
        onEnter={vi.fn<() => void>()}
        onBackspace={vi.fn<() => void>()}
        t={tPt}
      />
    );
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it("keeps letter keys out of the tab order and leaves Enter/Backspace reachable", () => {
    render(
      <VirtualKeyboard
        keyStatuses={{}}
        onChar={vi.fn<(char: string) => void>()}
        onEnter={vi.fn<() => void>()}
        onBackspace={vi.fn<() => void>()}
        t={tPt}
      />
    );
    expect(screen.getByRole("button", { name: "A" }).tabIndex).toBe(-1);
    expect(screen.getByRole("button", { name: "Z" }).tabIndex).toBe(-1);
    expect(screen.getByRole("button", { name: tPt.enter }).tabIndex).toBe(0);
    expect(screen.getByRole("button", { name: tPt.backspace }).tabIndex).toBe(0);
  });
});
