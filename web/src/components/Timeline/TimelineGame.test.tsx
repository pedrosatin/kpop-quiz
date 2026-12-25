import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMessages } from "../../i18n/catalog";
import type { TimelinePuzzle } from "../../lib/quiz-types";
import { loadPlayerStats, markGameMatchRecorded } from "../../lib/player-stats";
import fixture from "../../tests/fixtures/timeline.daily.json";
import { TimelineGame } from "./TimelineGame";
import { formatCalendarDate } from "../../lib/format-date";
import { dayAfter, onDay, resetStaleDaily, serveDailyBoard, trackDailyParam } from "../../test/stale-daily";
import {
  calculateScore,
  getCanonicalChronologicalOrder,
  getInitialTimelineEventIds,
} from "./timeline-utils";

const puzzle = fixture as unknown as TimelinePuzzle;
const pt = getMessages("pt-BR");

describe("TimelineGame", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(performance, "now").mockReturnValue(1000);
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders loading state with the board skeleton while loading", () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    render(<TimelineGame locale="pt-BR" />);
    const timeline = document.getElementById("timeline");
    expect(timeline).toBeInTheDocument();
    expect(within(timeline!).getByText(pt.loading)).toBeInTheDocument();
    expect(timeline!.querySelector(".skeleton-region")).toBeInTheDocument();
    expect(timeline!.querySelector(".loader")).toBeNull();
  });

  it("renders missing error and retries loading when clicking retry", async () => {
    const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response("Not Found", { status: 404 }))
      .mockResolvedValueOnce(new Response("Not Found", { status: 404 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(puzzle)));
    vi.stubGlobal("fetch", fetchMock);

    render(<TimelineGame locale="pt-BR" />);
    expect(await screen.findByText(pt.artifactMissing)).toBeInTheDocument();
    expect(screen.getByTestId("game-missing")).toHaveAttribute("data-error-kind", "missing");
    const retryBtn = screen.getByTestId("game-retry");
    expect(retryBtn).toHaveTextContent(pt.retry);
    expect(retryBtn).toBeInTheDocument();

    fireEvent.click(retryBtn);
    expect(await screen.findByRole("button", { name: "Verificar ordem" })).toBeInTheDocument();
  });

  it("renders general load error on invalid response and retries", async () => {
    const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>()
      .mockResolvedValueOnce(new Response("invalid json", { status: 500 }))
      .mockResolvedValueOnce(new Response(JSON.stringify(puzzle)));
    vi.stubGlobal("fetch", fetchMock);

    render(<TimelineGame locale="pt-BR" />);
    expect(await screen.findByText(pt.loadError)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: pt.retry }));
    expect(await screen.findByRole("button", { name: "Verificar ordem" })).toBeInTheDocument();
  });

  it("renders board and controls with puzzle prop in pt-BR and en", () => {
    const { unmount } = render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    expect(document.getElementById("timeline")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Verificar ordem" })).toBeInTheDocument();

    unmount();
    render(<TimelineGame locale="en" puzzle={puzzle} />);
    expect(screen.getByRole("button", { name: "Check order" })).toBeInTheDocument();
  });

  it("moves cards and transitions to TimelineResults on submit", async () => {
    render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    const cards = screen.getAllByRole("listitem");
    const movedTitle = within(cards[1]!).getByRole("heading").textContent;
    const upBtn = within(cards[1]!).getByRole("button", { name: `Mover "${movedTitle}" para cima` });

    fireEvent.click(upBtn);
    const reordered = screen.getAllByRole("listitem");
    expect(within(reordered[0]!).getByText(movedTitle)).toBeInTheDocument();

    const submitBtn = screen.getByRole("button", { name: "Verificar ordem" });
    fireEvent.click(submitBtn);

    const heading = await screen.findByRole("heading", { name: /^(Tudo na ordem!|Parte na ordem certa!|A ordem era difícil)$/ });
    expect(heading).toBeInTheDocument();
    expect(document.activeElement).toBe(heading);
    expect(screen.getByRole("button", { name: "Copiar resultado" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Verificar ordem" })).not.toBeInTheDocument();
    const report = new URL(screen.getByTestId("end-actions-report").getAttribute("href")!).searchParams.get("body")!;
    expect(report).toContain(`puzzle_id: \`${puzzle.puzzle_id}\``);
    expect(report).toContain(puzzle.events[0]!.evidence[0]!.source_url);
  });

  it.each([
    ["pt-BR", "Verificar ordem", "para cima", /^(Tudo na ordem!|Parte na ordem certa!|A ordem era difícil)$/, "Sua posição: 4"],
    ["en", "Check order", "up", /^(All in order!|Some in the right order!|Tough timeline today)$/, "Your position: 4"],
  ] as const)("keeps the order built before a reload and records only the submit (%s)", async (locale, submit, up, scoreHeading, movedPosition) => {
    const titles = () => screen.getAllByRole("listitem").map((card) => within(card).getByRole("heading").textContent);
    const { unmount } = render(<TimelineGame locale={locale} puzzle={puzzle} />);
    const opening = titles();
    const cards = screen.getAllByRole("listitem");
    fireEvent.click(within(cards[4]!).getByRole("button", { name: new RegExp(`${up}$`) }));
    const built = titles();
    expect(built).not.toEqual(opening);
    unmount();

    render(<TimelineGame locale={locale} puzzle={puzzle} />);
    expect(titles()).toEqual(built);
    expect(loadPlayerStats().games.timeline?.played ?? 0).toBe(0);

    fireEvent.click(screen.getByRole("button", { name: submit }));
    await screen.findByRole("heading", { name: scoreHeading });
    expect(loadPlayerStats().games.timeline?.played).toBe(1);
    const movedItem = Array.from(document.querySelectorAll<HTMLElement>(".timeline-results-item"))
      .find((item) => item.textContent?.includes(built[3]!))!;
    expect(within(movedItem).getByTestId("timeline-result-positions")).toHaveTextContent(movedPosition);
  });

  it("shows the day as done instead of a draft when the date was finished on another board", () => {
    markGameMatchRecorded("timeline", `daily-${puzzle.reference_date}`);
    localStorage.setItem(`kpop-timeline-${puzzle.puzzle_id}`, JSON.stringify({
      puzzleId: puzzle.puzzle_id,
      referenceDate: puzzle.reference_date,
      orderedEventIds: puzzle.events.map((event) => event.id),
      submitted: false,
    }));
    render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    expect(screen.getByTestId("daily-done")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Verificar ordem" })).toBeNull();
  });

  it("counts a puzzle finished in this visit once", async () => {
    const { unmount } = render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    fireEvent.click(screen.getByRole("button", { name: "Verificar ordem" }));
    await screen.findByRole("heading", { name: /^(Tudo na ordem!|Parte na ordem certa!|A ordem era difícil)$/ });
    expect(loadPlayerStats().games.timeline?.played).toBe(1);

    unmount();
    render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    await screen.findByRole("heading", { name: /^(Tudo na ordem!|Parte na ordem certa!|A ordem era difícil)$/ });
    expect(loadPlayerStats().games.timeline?.played).toBe(1);
  });

  it("does not count a restored puzzle whose finish was already recorded", async () => {
    markGameMatchRecorded("timeline", `timeline-${puzzle.puzzle_id}`);
    const canonical = getCanonicalChronologicalOrder(puzzle.events);
    const evaluated = calculateScore(canonical, canonical);
    localStorage.setItem(
      `kpop-timeline-${puzzle.puzzle_id}`,
      JSON.stringify({
        puzzleId: puzzle.puzzle_id,
        referenceDate: puzzle.reference_date,
        orderedEventIds: canonical.map((event) => event.id),
        submitted: true,
        score: evaluated.score,
        results: evaluated.results,
      }),
    );
    render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);

    await screen.findByRole("heading", { name: /^(Tudo na ordem!|Parte na ordem certa!|A ordem era difícil)$/ });
    expect(loadPlayerStats().games.timeline?.played ?? 0).toBe(0);
  });

  it("records a partial-score submit as played without a win", async () => {
    render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    // Opening order is already off the solution; verify without rearranging.
    fireEvent.click(screen.getByRole("button", { name: "Verificar ordem" }));
    await screen.findByRole("heading", { name: /^(Tudo na ordem!|Parte na ordem certa!|A ordem era difícil)$/ });

    expect(loadPlayerStats().games.timeline?.played).toBe(1);
    expect(loadPlayerStats().games.timeline?.won).toBe(0);
  });

  it("starts shuffled so an untouched submit is not a perfect score", async () => {
    render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    const initialIds = screen.getAllByRole("listitem").map(
      (item) => item.getAttribute("data-testid")?.replace("timeline-card-", ""),
    );
    expect(initialIds).toEqual(getInitialTimelineEventIds(puzzle));
    expect(initialIds).not.toEqual(
      getCanonicalChronologicalOrder(puzzle.events).map((event) => event.id),
    );

    fireEvent.click(screen.getByRole("button", { name: "Verificar ordem" }));
    const heading = await screen.findByRole("heading", { name: /^(Tudo na ordem!|Parte na ordem certa!|A ordem era difícil)$/ });
    expect(heading).toBeInTheDocument();
    expect(screen.getByTestId("result-card-score").textContent).not.toMatch(/^5\/5/);
  });

  it("records a win when submitting the canonical order", async () => {
    render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    const canonical = getCanonicalChronologicalOrder(puzzle.events);

    // Reorder via move buttons until the board matches the solution.
    for (let target = 0; target < canonical.length; target++) {
      const cards = screen.getAllByRole("listitem");
      const currentIndex = cards.findIndex(
        (card) => card.getAttribute("data-testid") === `timeline-card-${canonical[target]!.id}`,
      );
      expect(currentIndex).toBeGreaterThanOrEqual(0);
      for (let from = currentIndex; from > target; from--) {
        const title = canonical[target]!.title["pt-BR"];
        const btn = within(screen.getAllByRole("listitem")[from]!).getByRole("button", {
          name: `Mover "${title}" para cima`,
        });
        fireEvent.click(btn);
      }
    }

    fireEvent.click(screen.getByRole("button", { name: "Verificar ordem" }));
    expect(await screen.findByTestId("result-card-score")).toHaveTextContent("5/5");

    expect(loadPlayerStats().games.timeline?.played).toBe(1);
    expect(loadPlayerStats().games.timeline?.won).toBe(1);
  });

  it("submits on give-up and reveals the canonical order", async () => {
    render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.click(screen.getByRole("button", { name: "Sim, desistir" }));

    const heading = await screen.findByRole("heading", { name: "Confira a ordem" });
    expect(heading).toBeInTheDocument();
    expect(document.activeElement).toBe(heading);
    expect(screen.queryByRole("button", { name: "Desistir" })).not.toBeInTheDocument();

    const canonical = getCanonicalChronologicalOrder(puzzle.events);
    const items = [...document.querySelectorAll(".timeline-results-list > li")];
    expect(items).toHaveLength(canonical.length);
    for (const [index, event] of canonical.entries()) {
      expect(items[index]!.textContent).toContain(event.title["pt-BR"]);
    }
  });

  it("asks for confirmation before giving up and keeps the board on cancel or Escape", () => {
    render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    expect(screen.getByRole("dialog", { name: "Desistir da partida?" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Confira a ordem" })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog", { name: "Desistir da partida?" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desistir" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Desistir" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Desistir da partida?" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Desistir" })).toBeInTheDocument();
  });

  it("shows English give-up confirmation copy on timeline", () => {
    render(<TimelineGame locale="en" puzzle={puzzle} />);
    fireEvent.click(screen.getByRole("button", { name: "Give up" }));
    expect(screen.getByRole("dialog", { name: "Give up this game?" })).toBeInTheDocument();
    expect(screen.getByText("You will lose your progress in this game.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Give up" })).toBeInTheDocument();
  });

  it("restores a persisted give-up as a loss when the stats marker is absent", async () => {
    localStorage.setItem(`kpop-timeline-${puzzle.puzzle_id}`, JSON.stringify({
      puzzleId: puzzle.puzzle_id, referenceDate: puzzle.reference_date,
      orderedEventIds: getCanonicalChronologicalOrder(puzzle.events).map(event => event.id),
      submitted: true, gaveUp: true, score: 5, results: [true, true, true, true, true],
    }));
    const { unmount } = render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    await screen.findByRole("heading", { name: "Confira a ordem" });
    expect(loadPlayerStats().games.timeline).toMatchObject({ played: 1, won: 0 });
    unmount();
    render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    await screen.findByRole("heading", { name: "Confira a ordem" });
    expect(loadPlayerStats().games.timeline).toMatchObject({ played: 1, won: 0 });
  });

  it.each(["pt-BR", "en"] as const)("persists a correct-order give-up as a loss with explicit share text (%s)", async (locale) => {
    const share = vi.fn<Navigator["share"]>().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share });
    const { unmount } = render(<TimelineGame locale={locale} puzzle={puzzle} />);
    const canonical = getCanonicalChronologicalOrder(puzzle.events);
    for (const [target, event] of canonical.entries()) {
      let current = screen.getAllByRole("listitem").findIndex(card => card.dataset.testid === `timeline-card-${event.id}`);
      while (current > target) {
        fireEvent.click(document.getElementById(`timeline-move-up-${event.id}`)!);
        current--;
      }
    }
    fireEvent.click(screen.getByRole("button", { name: locale === "pt-BR" ? "Desistir" : "Give up" }));
    fireEvent.click(screen.getByRole("button", { name: locale === "pt-BR" ? "Sim, desistir" : "Yes, give up" }));
    const heading = locale === "pt-BR" ? "Confira a ordem" : "See the right order";
    await screen.findByRole("heading", { name: heading });
    expect(screen.getByTestId("result-card-score")).toHaveTextContent("5/5");
    expect(loadPlayerStats().games.timeline).toMatchObject({ played: 1, won: 0 });
    vi.mocked(performance.now).mockReturnValue(2000);
    fireEvent.click(screen.getByRole("button", { name: locale === "pt-BR" ? "Compartilhar resultado" : "Share result" }));
    expect(share).toHaveBeenCalledWith({ text: expect.stringContaining(locale === "pt-BR" ? "Desistência · Pontuação da sequência: 5/5" : "Gave up · Sequence score: 5/5") });
    unmount();
    render(<TimelineGame locale={locale} puzzle={puzzle} />);
    await screen.findByRole("heading", { name: heading });
    expect(loadPlayerStats().games.timeline).toMatchObject({ played: 1, won: 0 });
  });

  it("has zero accessibility violations with axe-core in playing and submitted states", async () => {
    const { container } = render(<TimelineGame locale="pt-BR" puzzle={puzzle} />);
    expect((await axe.run(container)).violations).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Verificar ordem" }));
    await screen.findByRole("heading", { name: /^(Tudo na ordem!|Parte na ordem certa!|A ordem era difícil)$/ });
    expect((await axe.run(container)).violations).toEqual([]);
  });
});

describe("Timeline board from an earlier day", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(performance, "now").mockReturnValue(1000);
    serveDailyBoard(puzzle);
  });

  afterEach(() => {
    resetStaleDaily();
    vi.restoreAllMocks();
  });

  async function playLoadedBoard() {
    render(<TimelineGame locale="pt-BR" />);
    fireEvent.click(await screen.findByRole("button", { name: "Verificar ordem" }));
    await screen.findByRole("heading", { name: /^(Tudo na ordem!|Parte na ordem certa!|A ordem era difícil)$/ });
  }

  it("shows the board's date and counts no daily match when today's is not out", async () => {
    onDay(dayAfter(puzzle.reference_date));
    const daily = trackDailyParam();
    await playLoadedBoard();

    expect(screen.getByTestId("stale-daily-notice")).toHaveTextContent(
      pt.staleDaily(formatCalendarDate(puzzle.reference_date, "pt-BR")),
    );
    expect(loadPlayerStats().games["timeline"]?.played ?? 0).toBe(0);
    await vi.waitFor(() => expect(daily()).toEqual(["no", "no"]));
  });

  it("restores a draft on a board from an earlier day and still counts no daily match", async () => {
    onDay(dayAfter(puzzle.reference_date));
    const titles = () => screen.getAllByRole("listitem").map((card) => within(card).getByRole("heading").textContent);
    const first = render(<TimelineGame locale="pt-BR" />);
    await screen.findByRole("button", { name: "Verificar ordem" });
    fireEvent.click(within(screen.getAllByRole("listitem")[4]!).getByRole("button", { name: /para cima$/ }));
    const built = titles();
    first.unmount();

    render(<TimelineGame locale="pt-BR" />);
    await screen.findByRole("button", { name: "Verificar ordem" });
    expect(titles()).toEqual(built);
    expect(screen.getByTestId("stale-daily-notice")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Verificar ordem" }));
    await screen.findByRole("heading", { name: /^(Tudo na ordem!|Parte na ordem certa!|A ordem era difícil)$/ });
    expect(loadPlayerStats().games["timeline"]?.played ?? 0).toBe(0);
  });

  it("keeps today's board as the daily challenge", async () => {
    onDay(puzzle.reference_date);
    const daily = trackDailyParam();
    await playLoadedBoard();

    expect(screen.queryByTestId("stale-daily-notice")).toBeNull();
    expect(loadPlayerStats().games["timeline"]?.played).toBe(1);
    await vi.waitFor(() => expect(daily()).toEqual(["yes", "yes"]));
  });
});
