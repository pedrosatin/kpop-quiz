import { act, cleanup, render, screen } from "@testing-library/preact";
import { renderToString } from "preact-render-to-string";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { messages as ptMessages } from "../../i18n/messages-pt-BR";
import { messages as enMessages } from "../../i18n/messages-en";
import { provideMessages } from "../../i18n/registry";
import { gameNavItems } from "../../lib/game-nav-items";
import type { QuizStage } from "../Quiz/Quiz";

const stageListeners: Array<(stage: QuizStage) => void> = [];

vi.mock("../Quiz/Quiz", () => ({
  Quiz: ({ onStageChange }: { onStageChange?: (stage: QuizStage) => void }) => {
    if (onStageChange) stageListeners.push(onStageChange);
    return <section id="quiz" data-testid="game-setup" />;
  },
}));

const { HomeHub, hubDateLabel } = await import("./HomeHub");

provideMessages("pt-BR", ptMessages);
provideMessages("en", enMessages);

describe("HomeHub", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    localStorage.clear();
    stageListeners.length = 0;
    vi.unstubAllGlobals();
  });

  it.each([
    [0, "2026-11-10", false, false],
    [1, "2026-11-10", false, false],
    [2, "2026-11-10", false, true],
    [2, "2026-11-09", true, true],
    [2, "2026-11-08", false, true],
    [2, "2026-11-08", true, false],
    [2, "2026-11-07", false, false],
  ] as const)("shows only an active streak (%i, %s, grace used %s)", (currentStreak, lastPlayedDate, graceDayUsed, visible) => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-10T15:00:00Z"));
    localStorage.setItem("kpop-player-stats-v1", JSON.stringify({
      version: 1, overall: { currentStreak, lastPlayedDate, graceDayUsed },
    }));
    const { container } = render(<HomeHub locale="en" games={gameNavItems("en", enMessages, "", "quiz")} />);
    expect(container.querySelector(".hub-meta")?.textContent?.includes("2-day streak")).toBe(visible);
  });

  it("serves the heading, the quiz and the other nine games as links in the static HTML", () => {
    const games = gameNavItems("pt-BR", ptMessages, "", "quiz");
    const html = renderToString(<HomeHub locale="pt-BR" games={games} />);
    expect(html.match(/<h1\b/g)).toHaveLength(1);
    expect(html).toContain("Quiz e jogos de K-pop");
    expect(html).toContain('data-stage="hub"');
    for (const game of games.filter((item) => item.key !== "quiz")) expect(html).toContain(`href="${game.href}"`);
    expect(html).not.toContain('href="/pt-br/"');
  });

  it("steps aside while the quiz is played and comes back under the result", async () => {
    const games = gameNavItems("en", enMessages, "", "quiz");
    render(<HomeHub locale="en" games={games} />);
    const hub = screen.getByTestId("home-hub");
    expect(screen.getByTestId("hub-meta")).toHaveTextContent(/ · 0 of 10 done$/);

    await act(() => stageListeners.at(-1)!("play"));
    expect(hub).toHaveAttribute("data-stage", "play");
    expect(screen.getByRole("heading", { level: 1, name: "K-pop quiz and games" })).toBeInTheDocument();

    await act(() => stageListeners.at(-1)!("after"));
    expect(hub).toHaveAttribute("data-stage", "after");
    expect(screen.getByRole("link", { name: /^Grid,/ })).toHaveAttribute("href", "/en/grid/");
  });

  it("writes the day with its weekday in each language", () => {
    expect(hubDateLabel("2026-12-04", "pt-BR")).toBe("Sexta-feira, 4 de dezembro");
    expect(hubDateLabel("2026-12-04", "en")).toBe("Friday, December 4");
  });
});
