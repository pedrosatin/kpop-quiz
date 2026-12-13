import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StatsModal } from "./StatsModal";
import { getMessages } from "../../i18n/catalog";
import type { PlayerStats } from "../../lib/player-stats";

const sampleStats: PlayerStats = {
  version: 1,
  overall: {
    played: 10,
    won: 8,
    currentStreak: 4,
    maxStreak: 6,
    lastPlayedDate: "2026-09-18",
  },
  games: {
    quiz: {
      played: 4,
      won: 4,
      currentStreak: 4,
      maxStreak: 4,
      lastPlayedDate: "2026-09-18",
    },
    grid: {
      played: 2,
      won: 1,
      currentStreak: 1,
      maxStreak: 1,
      lastPlayedDate: "2026-09-18",
    },
    connections: {
      played: 1,
      won: 1,
      currentStreak: 1,
      maxStreak: 1,
      lastPlayedDate: "2026-09-18",
    },
    "name-guess": {
      played: 2,
      won: 1,
      currentStreak: 0,
      maxStreak: 1,
      lastPlayedDate: "2026-09-18",
      guessDistribution: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 0, 6: 0 },
    },
    "word-search": {
      played: 1,
      won: 1,
      currentStreak: 1,
      maxStreak: 1,
      lastPlayedDate: "2026-09-18",
    },
    timeline: {
      played: 2,
      won: 1,
      currentStreak: 1,
      maxStreak: 1,
      lastPlayedDate: "2026-09-18",
    },
    map: {
      played: 0,
      won: 0,
      currentStreak: 0,
      maxStreak: 0,
    },
    code: {
      played: 0,
      won: 0,
      currentStreak: 0,
      maxStreak: 0,
    },
    crossword: {
      played: 0,
      won: 0,
      currentStreak: 0,
      maxStreak: 0,
    },
    strands: {
      played: 0,
      won: 0,
      currentStreak: 0,
      maxStreak: 0,
    },
  },
  dailySetsCompleted: 0,
};

describe("StatsModal component", () => {
  afterEach(() => {
    cleanup();
  });

  it.each(["pt-BR", "en"] as const)("shows grace use only for the active streak in %s", (locale) => {
    const stats = structuredClone(sampleStats);
    stats.overall.graceDayUsed = true;
    stats.games.grid.graceDayUsed = true;
    const messages = getMessages(locale);
    const view = render(<StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale={locale} stats={stats} />);
    expect(screen.getByText(locale === "en" ? "1 grace day used" : "1 dia de folga usado")).toBeInTheDocument();
    expect(screen.getByText(messages.statsGraceDayHelp)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Quiz" }));
    expect(screen.queryByText(messages.statsGraceDayUsed)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: messages.gameGrid }));
    expect(screen.getByText(messages.statsGraceDayUsed)).toBeInTheDocument();
    view.unmount();
    stats.overall.currentStreak = 0;
    render(<StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale={locale} stats={stats} />);
    expect(screen.queryByText(messages.statsGraceDayUsed)).not.toBeInTheDocument();
  });

  it("does not render when isOpen is false", () => {
    const { container } = render(
      <StatsModal isOpen={false} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />
    );
    expect(container.firstChild).toBeNull();
  });

  it("renders with correct dialog accessibility attributes when open", () => {
    render(
      <StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />
    );

    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("aria-labelledby", "stats-modal-title");
    expect(screen.getByText("Suas estatísticas")).toBeInTheDocument();
  });

  it("displays correct overall summary metrics", () => {
    render(
      <StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />
    );

    expect(screen.getByText("10")).toBeInTheDocument(); // Played
    expect(screen.getByText("80%")).toBeInTheDocument(); // Win rate (8/10)
    expect(screen.getByText(/4/)).toBeInTheDocument(); // Current streak
    expect(screen.getByText("6")).toBeInTheDocument(); // Max streak
  });

  it("switches tabs and updates metrics", () => {
    render(
      <StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />
    );

    const quizTab = screen.getByRole("tab", { name: "Quiz" });
    fireEvent.click(quizTab);

    expect(quizTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("100%")).toBeInTheDocument(); // Quiz win rate (4/4)
  });

  it("explains the streak of the tab on screen", () => {
    const overallRule = "A sequência geral conta os dias seguidos com pelo menos um desafio diário concluído, com vitória ou derrota.";
    const gameRule = "A sequência de cada jogo conta as vitórias seguidas em desafios diários, e uma derrota volta a zero.";
    render(<StatsModal isOpen={true} onClose={() => {}} locale="pt-BR" stats={sampleStats} />);

    expect(screen.getByText(overallRule)).toBeInTheDocument();
    expect(screen.queryByText(gameRule)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Quiz" }));

    expect(screen.getByText(gameRule)).toBeInTheDocument();
    expect(screen.queryByText(overallRule)).not.toBeInTheDocument();
  });

  it("displays guess distribution chart on name-guess tab", () => {
    const { container } = render(
      <StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />
    );

    const nameGuessTab = screen.getByRole("tab", { name: "Adivinhe o nome" });
    fireEvent.click(nameGuessTab);

    expect(screen.getByText("Palpites por partida")).toBeInTheDocument();
    const chart = container.querySelector(".stats-distribution-chart");
    expect(chart).toBeInTheDocument();
    // Verify rows 1 through 6 exist inside the chart
    for (let i = 1; i <= 6; i++) {
      const attemptLabel = chart?.querySelector(`.stats-attempt-num:nth-child(1)`);
      expect(attemptLabel).toBeInTheDocument();
    }
    // Six guess counts and the loss row.
    const rows = container.querySelectorAll(".stats-distribution-row");
    expect(rows).toHaveLength(7);
  });

  it("shows timeline tab and updates metrics on switch", () => {
    render(
      <StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />
    );

    const timelineTab = screen.getByRole("tab", { name: "Linha do Tempo" });
    fireEvent.click(timelineTab);

    expect(timelineTab).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("50%")).toBeInTheDocument(); // Timeline win rate (1/2)
  });

  it("triggers onClose when close button is clicked", () => {
    const onClose = vi.fn<() => void>();
    render(
      <StatsModal isOpen={true} onClose={onClose} locale="pt-BR" stats={sampleStats} />
    );

    const closeBtn = screen.getByRole("button", { name: "Fechar estatísticas" });
    fireEvent.click(closeBtn);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("triggers onClose when Escape is pressed", () => {
    const onClose = vi.fn<() => void>();
    render(
      <StatsModal isOpen={true} onClose={onClose} locale="pt-BR" stats={sampleStats} />
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("focuses Close once opened, unless a control inside already took the focus", () => {
    vi.useFakeTimers();
    try {
      const view = render(<StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />);
      vi.advanceTimersByTime(30);
      expect(screen.getByRole("button", { name: "Fechar estatísticas" })).toHaveFocus();
      view.unmount();

      // A busy device fires the timer late, after the player picked a file
      // and the import confirmation focused its Cancel.
      render(<StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />);
      const inside = screen.getByRole("button", { name: "Apagar dados" });
      inside.focus();
      vi.advanceTimersByTime(30);
      expect(inside).toHaveFocus();
    } finally {
      vi.useRealTimers();
    }
  });

  it("wraps keyboard focus between the first and last controls", () => {
    render(<StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />);
    const first = screen.getByRole("button", { name: "Fechar estatísticas" });
    const last = screen.getByRole("button", { name: "Apagar dados" });
    first.focus();
    fireEvent.keyDown(first, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(first).toHaveFocus();
  });

  it("triggers onClose when clicking backdrop", () => {
    const onClose = vi.fn<() => void>();
    const { container } = render(
      <StatsModal isOpen={true} onClose={onClose} locale="pt-BR" stats={sampleStats} />
    );

    const backdrop = container.querySelector(".modal-backdrop") as HTMLElement;
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("does not trigger onClose when clicking inside the modal card", () => {
    const onClose = vi.fn<() => void>();
    const { container } = render(
      <StatsModal isOpen={true} onClose={onClose} locale="pt-BR" stats={sampleStats} />
    );

    const card = container.querySelector(".modal-card") as HTMLElement;
    fireEvent.click(card);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("says what counts as a win on every tab, in Portuguese and English", () => {
    const { unmount } = render(<StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />);
    expect(screen.getByText(/Cada aba diz o que conta como vitória/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Quiz" }));
    expect(screen.getByText("Vitória: acertar pelo menos metade das perguntas (5 de 10).")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Mapa" }));
    expect(screen.getByText("Vitória: acertar o país de pelo menos metade das datas (5 de 10), sem desistir.")).toBeInTheDocument();
    unmount();

    render(<StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="en" initialTab="name-guess" stats={sampleStats} />);
    expect(screen.getByText("Win: guess the name in 6 tries or fewer.")).toBeInTheDocument();
  });

  it("opens on the tab it is given", () => {
    render(<StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" initialTab="connections" stats={sampleStats} />);
    expect(screen.getByRole("tab", { name: "Conexões" })).toHaveAttribute("aria-selected", "true");
  });

  it("gives focus back to the control that opened it, even when that control never had focus", () => {
    const opener = document.createElement("button");
    const elsewhere = document.createElement("h2");
    elsewhere.tabIndex = -1;
    document.body.append(opener, elsewhere);
    // A scripted click, or a tap in Safari, leaves focus where it was.
    elsewhere.focus();
    const focusSpy = vi.spyOn(opener, "focus");
    const { rerender } = render(
      <StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} returnFocusRef={{ current: opener }} />
    );
    rerender(
      <StatsModal isOpen={false} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} returnFocusRef={{ current: opener }} />
    );
    expect(opener).toHaveFocus();
    // The page stays where the player left it.
    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
    opener.remove();
    elsewhere.remove();
  });

  it("without an opener, gives focus back to the element focused before it opened", () => {
    const before = document.createElement("button");
    document.body.append(before);
    before.focus();
    const { rerender } = render(<StatsModal isOpen={true} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />);
    screen.getByRole("button", { name: "Fechar estatísticas" }).focus();
    rerender(<StatsModal isOpen={false} onClose={vi.fn<() => void>()} locale="pt-BR" stats={sampleStats} />);
    expect(before).toHaveFocus();
    before.remove();
  });
});
