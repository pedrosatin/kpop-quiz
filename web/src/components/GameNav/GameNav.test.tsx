import { act, cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "preact-render-to-string";
import { GamesMenu, type GameNavItem } from "./GameNav";
import { dailyReferenceDate } from "../../data/daily-artifact";
import { DAILY_DONE_EVENT } from "../../lib/daily-progress";
import { markDailyGameStarted } from "../../lib/daily-started";
import { recordGameFinish } from "../../lib/player-stats";
import { messages as ptMessages } from "../../i18n/messages-pt-BR";
import { provideMessages } from "../../i18n/registry";
import { gameNavItems } from "../../lib/game-nav-items";

provideMessages("pt-BR", ptMessages);

const games: GameNavItem[] = gameNavItems("pt-BR", ptMessages, "", "grid");

describe("GamesMenu", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("offline"))));
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  it("serves a link to the home hub and every game as a link in the static HTML", () => {
    const html = renderToString(<GamesMenu games={games} locale="pt-BR" />);
    expect(html).toContain('href="/pt-br/#games"');
    for (const game of games) expect(html).toContain(`href="${game.href}"`);
    expect(html).toMatch(/<div[^>]*class="games-backdrop[^"]*"[^>]*hidden/);
  });

  it("opens the list as a dialog, traps focus, closes on Escape and gives focus back", () => {
    render(<GamesMenu games={games} locale="pt-BR" />);
    const button = screen.getByTestId("games-menu-button");
    expect(button.tagName).toBe("BUTTON");
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("dialog")).toBeNull();

    fireEvent.click(button);
    const dialog = screen.getByRole("dialog", { name: "Jogos de hoje" });
    expect(button).toHaveAttribute("aria-expanded", "true");
    const close = screen.getByRole("button", { name: "Fechar a lista de jogos" });
    expect(close).toHaveFocus();
    expect(screen.getByRole("link", { name: /^Grade/ })).toHaveAttribute("aria-current", "page");

    const links = dialog.querySelectorAll("a");
    (links[links.length - 1] as HTMLElement).focus();
    fireEvent.keyDown(window, { key: "Tab" });
    expect(close).toHaveFocus();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button).toHaveAttribute("aria-expanded", "false");
    expect(button).toHaveFocus();
  });

  it("grows the desktop popover from the center of the Jogos button", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(min-width: 48rem)" }));
    render(<GamesMenu games={games} locale="pt-BR" />);
    const button = screen.getByTestId("games-menu-button");
    const panel = screen.getByTestId("games-panel");
    vi.spyOn(button, "getBoundingClientRect").mockReturnValue(DOMRect.fromRect({ x: 920, y: 8, width: 104, height: 40 }));
    vi.spyOn(panel, "offsetLeft", "get").mockReturnValue(900);
    vi.spyOn(panel, "offsetWidth", "get").mockReturnValue(384);

    fireEvent.click(button);
    expect(panel.style.transformOrigin).toBe("72px 0px");
  });

  it("keeps the phone sheet without a measured origin", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false }));
    render(<GamesMenu games={games} locale="pt-BR" />);
    const panel = screen.getByTestId("games-panel");
    panel.style.transformOrigin = "10px 0px";

    fireEvent.click(screen.getByTestId("games-menu-button"));
    expect(panel.style.transformOrigin).toBe("");
  });

  it("shows done, in progress and the count of today's published games", () => {
    const today = dailyReferenceDate();
    recordGameFinish("connections", false, today);
    recordGameFinish("quiz", true, "2020-01-01");
    markDailyGameStarted("grid", today);
    render(<GamesMenu games={games} locale="pt-BR" />);

    const button = screen.getByTestId("games-menu-button");
    expect(button).toHaveAccessibleName("Jogos de hoje, 1 de 10 feitos");
    expect(button).toHaveTextContent("1/10");
    fireEvent.click(button);
    expect(screen.getByRole("link", { name: /^Conexões,\s?Feito hoje$/ })).toHaveAttribute("href", "/pt-br/conexoes/");
    expect(screen.getByRole("link", { name: /^Grade,\s?Em andamento$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Quiz,\s?10 perguntas com fonte$/ })).toBeInTheDocument();
  });

  it("marks the game whose result just showed", async () => {
    render(<GamesMenu games={games} locale="pt-BR" />);
    await act(() => {
      window.dispatchEvent(new CustomEvent(DAILY_DONE_EVENT, { detail: "grid" }));
    });
    expect(screen.getByTestId("games-menu-button")).toHaveTextContent("1/10");
    expect(screen.getByTestId("games-panel-grid")).toHaveAttribute("data-state", "done");
  });
});
