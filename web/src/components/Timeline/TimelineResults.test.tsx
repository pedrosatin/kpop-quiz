import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TimelinePuzzle } from "../../lib/timeline-types";
import fixture from "../../tests/fixtures/timeline.daily.json";
import releaseFixture from "../../tests/fixtures/timeline-releases.daily.json";
import { calculateScore, getCanonicalChronologicalOrder } from "./timeline-utils";
import { TimelineResults } from "./TimelineResults";
import { RESULT_GUARD_MS } from "../Results/use-result-action-guard";

const puzzle = fixture as unknown as TimelinePuzzle;
const canonicalEvents = getCanonicalChronologicalOrder(puzzle.events);
const sampleUrl = "https://kpopquiz.online/pt-br/linha-do-tempo/?s=timeline";
const sampleShareBody = "K-pop Quiz #12 · Linha do Tempo\nPontuação: 3/5 ⭐️\n🟩 🟥 🟩 🟥 🟩";
const sampleShareText = `${sampleShareBody}\n${sampleUrl}`;
const sampleSharePayload = { text: sampleShareText };

describe("TimelineResults", () => {
  let clock = 1000;

  beforeEach(() => {
    clock = 1000;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders results banner, revealed dates, and fallback titles", () => {
    const customEvents = [
      { ...canonicalEvents[0]!, title: { "pt-BR": "", en: "" } },
      canonicalEvents[1]!,
    ];
    const { unmount } = render(
      <TimelineResults score={3} totalEvents={5} canonicalEvents={customEvents} results={[true, false]} shareText={sampleShareText} locale="pt-BR" />
    );
    expect(screen.getByRole("heading", { name: /^(Tudo na ordem!|Parte na ordem certa!|A ordem era difícil)$/ })).toHaveAttribute("data-feedback", "result");
    expect(screen.getByTestId("result-card-score")).toHaveTextContent("3/5");
    expect(within(document.querySelector<HTMLElement>(".timeline-results-list")!).getByText(customEvents[0]!.entity_name)).toBeInTheDocument();
    expect(document.querySelector<HTMLElement>(".timeline-results-list")).toHaveAttribute("role", "list");

    unmount();
    render(
      <TimelineResults score={3} totalEvents={5} canonicalEvents={canonicalEvents} results={[true, false, true, false, true]} shareText={sampleShareText} locale="en" />
    );
    expect(screen.getByTestId("result-card-score")).toHaveTextContent("3/5");
    expect(screen.getByText(canonicalEvents[0]!.display_date.en)).toBeInTheDocument();
    expect(within(document.querySelector<HTMLElement>(".timeline-results-list")!).getByText(canonicalEvents[0]!.title.en)).toBeInTheDocument();
  });

  it("reveals release dates with release titles in both locales", () => {
    const releaseEvents = getCanonicalChronologicalOrder((releaseFixture as unknown as TimelinePuzzle).events);
    const results = releaseEvents.map(() => true);
    const { unmount } = render(
      <TimelineResults score={5} totalEvents={5} canonicalEvents={releaseEvents} results={results} shareText={sampleShareText} locale="pt-BR" />
    );
    const ptList = document.querySelector<HTMLElement>(".timeline-results-list")!;
    releaseEvents.forEach((event) => {
      expect(within(ptList).getByText(event.title["pt-BR"])).toBeInTheDocument();
      expect(within(ptList).getByText(event.display_date["pt-BR"])).toBeInTheDocument();
    });

    unmount();
    render(
      <TimelineResults score={5} totalEvents={5} canonicalEvents={releaseEvents} results={results} shareText={sampleShareText} locale="en" />
    );
    const enList = document.querySelector<HTMLElement>(".timeline-results-list")!;
    releaseEvents.forEach((event) => {
      expect(within(enList).getByText(event.title.en)).toBeInTheDocument();
      expect(within(enList).getByText(event.display_date.en)).toBeInTheDocument();
    });
  });

  it("renders accuracy indicators per position", () => {
    render(<TimelineResults score={3} totalEvents={5} canonicalEvents={canonicalEvents} results={[true, false, true, false, true]} shareText={sampleShareText} locale="pt-BR" />);
    expect(screen.getAllByRole("img", { name: /Posição correta/ })).toHaveLength(3);
    expect(screen.getAllByRole("img", { name: /Posição incorreta/ })).toHaveLength(2);
    expect(document.querySelector(".timeline-results-list")?.textContent).not.toMatch(/🟩|🟥/u);
    expect(screen.getAllByLabelText(/Posição correta/)).toHaveLength(3);
    expect(screen.getAllByLabelText(/Posição incorreta/)).toHaveLength(2);
  });

  it("shows where the player put each event next to its right position", () => {
    const playerOrder = [canonicalEvents[3]!, canonicalEvents[1]!, canonicalEvents[0]!, canonicalEvents[2]!, canonicalEvents[4]!];
    const { results } = calculateScore(playerOrder, canonicalEvents);
    const { unmount } = render(<TimelineResults score={2} totalEvents={5} canonicalEvents={canonicalEvents} events={playerOrder}
      results={results} shareText={sampleShareText} locale="pt-BR" />);
    const items = Array.from(document.querySelectorAll<HTMLElement>(".timeline-results-item"));
    expect(screen.getAllByTestId("timeline-result-positions").map((line) => line.textContent)).toEqual([
      "Sua posição: 3 · Posição certa: 1",
      "Sua posição: 2 · Posição certa: 2",
      "Sua posição: 4 · Posição certa: 3",
      "Sua posição: 1 · Posição certa: 4",
      "Sua posição: 5 · Posição certa: 5",
    ]);
    expect(within(items[0]!).getByLabelText("Posição incorreta")).toBeInTheDocument();
    expect(within(items[1]!).getByLabelText("Posição correta")).toBeInTheDocument();
    unmount();

    render(<TimelineResults score={2} totalEvents={5} canonicalEvents={canonicalEvents} events={playerOrder}
      results={results} shareText={sampleShareText} locale="en" />);
    expect(screen.getAllByTestId("timeline-result-positions")[0]).toHaveTextContent("Your position: 3 · Right position: 1");
  });

  it("shows only the right position when the player's order is unknown", () => {
    render(<TimelineResults score={0} totalEvents={5} canonicalEvents={canonicalEvents} results={[false, false, false, false, false]}
      shareText={sampleShareText} locale="pt-BR" />);
    expect(screen.getAllByTestId("timeline-result-positions")[0]).toHaveTextContent(/^Posição certa: 1$/);
  });

  it("displays sources panel with sanitization for external links", () => {
    const eventWithInvalidUrl = {
      ...canonicalEvents[0]!,
      evidence: [
        { fact_base_id: "fb-1", source_key: "safe", revision_id: 1, source_url: "https://example.com", locator: "p. 1" },
        { fact_base_id: "fb-2", source_key: "unsafe", revision_id: 2, source_url: "javascript:void(0)", locator: "p. 2" },
      ],
    };
    render(<TimelineResults score={3} totalEvents={5} canonicalEvents={[eventWithInvalidUrl]} results={[true]} shareText={sampleShareText} locale="pt-BR" />);
    expect(screen.getByRole("link", { name: /^Abrir fonte · example.com · / })).toHaveAttribute("href", "https://example.com/");
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
    expect(screen.getByText("unsafe, no trecho citado.")).toBeInTheDocument();
  });

  function renderShare(props: { locale?: "pt-BR" | "en"; onCopied?: () => void; onShareFailed?: () => void } = {}) {
    const result = render(
      <TimelineResults score={3} totalEvents={5} canonicalEvents={canonicalEvents} results={[true, false, true, false, true]} shareText={sampleShareText} locale="pt-BR" {...props} />
    );
    clock += RESULT_GUARD_MS;
    return result;
  }

  it("shares through navigator.share when available", async () => {
    const shareMock = vi.fn<Navigator["share"]>().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share: shareMock });
    renderShare();
    fireEvent.click(screen.getByRole("button", { name: "Compartilhar resultado" }));
    await waitFor(() => expect(shareMock).toHaveBeenCalledWith(sampleSharePayload));
  });

  it("handles AbortError without displaying share error", async () => {
    const shareMock = vi.fn<Navigator["share"]>().mockRejectedValue(new DOMException("Abort", "AbortError"));
    vi.stubGlobal("navigator", { share: shareMock });
    renderShare();
    fireEvent.click(screen.getByRole("button", { name: "Compartilhar resultado" }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByText(/Não deu para copiar/)).not.toBeInTheDocument();
  });

  it("falls back to navigator.clipboard.writeText when navigator.share throws non-abort error", async () => {
    const notAllowedError = new DOMException("Permission denied", "NotAllowedError");
    const shareMock = vi.fn<Navigator["share"]>().mockRejectedValue(notAllowedError);
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share: shareMock, clipboard: { writeText } });
    renderShare();
    fireEvent.click(screen.getByRole("button", { name: "Compartilhar resultado" }));
    await waitFor(() => expect(shareMock).toHaveBeenCalledWith(sampleSharePayload));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(sampleShareText));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Resultado copiado."));
  });

  it("copies with navigator.clipboard.writeText when navigator.share is undefined", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    const onCopied = vi.fn<() => void>();
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderShare({ onCopied });
    fireEvent.click(screen.getByRole("button", { name: "Copiar resultado" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(sampleShareText));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Resultado copiado."));
    expect(onCopied).toHaveBeenCalledTimes(1);
  });

  it("renders manual copy textarea when clipboard fails and calls onShareFailed", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockRejectedValue(new Error("Denied"));
    const onShareFailed = vi.fn<() => void>();
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderShare({ onShareFailed });
    fireEvent.click(screen.getByRole("button", { name: "Copiar resultado" }));
    const textarea = await screen.findByRole("textbox");
    expect(textarea).toHaveValue(sampleShareText);
    expect(onShareFailed).toHaveBeenCalledTimes(1);
    expect(textarea).toHaveAccessibleDescription("Não deu para copiar. Selecione o texto abaixo e copie.");
  });

  it("announces failure message in aria-live region when clipboard fails", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockRejectedValue(new Error("Denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { unmount } = renderShare();
    fireEvent.click(screen.getByRole("button", { name: "Copiar resultado" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Não deu para copiar. Selecione o texto abaixo e copie."));

    unmount();
    renderShare({ locale: "en" });
    fireEvent.click(screen.getByRole("button", { name: "Copy result" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Could not copy. Select the text below and copy it."));
  });

  it("announces copy success in aria-live region and updates key on repeated copy", async () => {
    const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderShare();
    fireEvent.click(screen.getByRole("button", { name: "Copiar resultado" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Resultado copiado."));
    clock += RESULT_GUARD_MS;
    fireEvent.click(screen.getByRole("button", { name: "Resultado copiado." }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("status")).toHaveTextContent("Resultado copiado.");
  });

  it("has zero accessibility violations with axe-core", async () => {
    const { container, unmount } = render(
      <TimelineResults score={3} totalEvents={5} canonicalEvents={canonicalEvents} results={[true, false, true, false, true]} shareText={sampleShareText} locale="pt-BR" />
    );
    expect((await axe.run(container)).violations).toEqual([]);

    unmount();
    const writeText = vi.fn<Clipboard["writeText"]>().mockRejectedValue(new Error("Denied"));
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    const { container: fallbackContainer } = renderShare();
    fireEvent.click(screen.getByRole("button", { name: "Copiar resultado" }));
    await screen.findByRole("textbox");
    expect((await axe.run(fallbackContainer)).violations).toEqual([]);
  });
});
