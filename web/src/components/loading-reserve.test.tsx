import { act, cleanup, render, screen } from "@testing-library/preact";
import { hydrate, render as preactRender, type ComponentChild } from "preact";
import { renderToString } from "preact-render-to-string";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CodeGroupsGame } from "./CodeGroups/CodeGroupsGame";
import { ConnectionsGame } from "./Connections/ConnectionsGame";
import { CrosswordGame } from "./Crossword/CrosswordGame";
import { IntersectionGrid } from "./Grid/IntersectionGrid";
import { MapPilotGame } from "./MapPilot/MapPilotGame";
import { NameGuessGame } from "./NameGuess/NameGuessGame";
import { StrandsGame } from "./Strands/StrandsGame";
import { TimelineGame } from "./Timeline/TimelineGame";
import { WordSearchGame } from "./WordSearch/WordSearchGame";

interface FetchedIsland {
  name: string;
  loadingClass: string;
  island: () => ComponentChild;
}

const FETCHED_ISLANDS: Record<string, FetchedIsland[]> = {
  "QuizState com className": [
    { name: "Conexões", loadingClass: "connections-loading", island: () => <ConnectionsGame locale="pt-BR" /> },
    { name: "Linha do tempo", loadingClass: "timeline-loading", island: () => <TimelineGame locale="pt-BR" /> },
  ],
  "seção própria com fetch no componente": [
    { name: "Código", loadingClass: "code-groups-loading", island: () => <CodeGroupsGame locale="pt-BR" /> },
    { name: "Cruzadinha", loadingClass: "crossword-loading", island: () => <CrosswordGame locale="pt-BR" /> },
    { name: "Adivinhe", loadingClass: "name-guess-loading", island: () => <NameGuessGame locale="pt-BR" /> },
    { name: "Palavras conectadas", loadingClass: "strands-loading", island: () => <StrandsGame locale="pt-BR" /> },
    { name: "Caça-palavras", loadingClass: "word-search-loading", island: () => <WordSearchGame locale="pt-BR" /> },
  ],
  "estado vindo de hook": [
    { name: "Grade", loadingClass: "grid-loading", island: () => <IntersectionGrid locale="pt-BR" /> },
  ],
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe.each(Object.entries(FETCHED_ISLANDS))("reserva de altura: %s", (_pattern, islands) => {
  it.each(islands)("$name marca o carregamento com $loadingClass e solta a classe no erro", async ({ loadingClass, island }) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        await gate;
        return new Response(null, { status: 404 });
      }),
    );

    const { container } = render(<>{island()}</>);
    const loading = container.querySelector<HTMLElement>(`.${loadingClass}`);
    expect(loading).toHaveClass(loadingClass);
    expect(screen.getByRole("status").closest("[aria-busy=true]")).toBeNull();

    release();
    const error = await screen.findByTestId("game-missing");
    expect(error).not.toHaveClass(loadingClass);
    expect(container.querySelector(`.${loadingClass}`)).toBeNull();
  });
});

describe("reserva de altura: dados locais sem fetch", () => {
  it("Mapa entrega map-pilot-loading no HTML do servidor e solta a classe na hidratação", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    try {
      host.innerHTML = renderToString(<MapPilotGame locale="pt-BR" seedDate="2026-09-24" />);
      expect(host.firstElementChild).toHaveClass("map-pilot-loading");
      expect(host.querySelector("[role=status]")!.closest("[aria-busy=true]")).toBeNull();

      await act(() => {
        hydrate(<MapPilotGame locale="pt-BR" seedDate="2026-09-24" />, host);
      });
      expect(host.firstElementChild).not.toHaveClass("map-pilot-loading");
      expect(host.querySelector(".map-pilot-loading")).toBeNull();
    } finally {
      await act(() => {
        preactRender(null, host);
      });
      host.remove();
    }
  });
});
