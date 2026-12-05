import { render, screen, within } from "@testing-library/preact";
import { describe, expect, it } from "vitest";
import { getMessages } from "../../i18n/catalog";
import { ResultCard } from "./ResultCard";

const pt = getMessages("pt-BR");
const en = getMessages("en");

describe("ResultCard", () => {
  it("shows the challenge number and date, the score, the verdict, one mark per item and the metrics", () => {
    render(
      <ResultCard
        game="quiz"
        locale="pt-BR"
        messages={pt}
        referenceDate="2026-12-04"
        score={8}
        total={10}
        title="Muito bem"
        marks={[true, true, false, true, true, true, false, true, true, true]}
        metrics={[
          { label: "Pontos", value: 800 },
          { label: "Tempo total", value: "01:42" },
        ]}
      />,
    );
    const card = screen.getByTestId("result-card");
    expect(card).toHaveClass("result-card--quiz");
    expect(screen.getByTestId("result-card-number")).toHaveTextContent("nº 78");
    expect(card).toHaveTextContent("04/12/2026");
    const score = screen.getByTestId("result-card-score");
    expect(score).toHaveTextContent("8/10");
    const title = screen.getByRole("heading", { level: 2, name: "Muito bem" });
    expect(title).toHaveAccessibleDescription("8 de 10");
    const marks = screen.getByRole("list", { name: "Acertos e erros" });
    expect(within(marks).getAllByRole("listitem")).toHaveLength(10);
    expect(within(marks).getAllByText("Erro")).toHaveLength(2);
    expect(within(marks).getAllByText("Acerto")).toHaveLength(8);
    const metrics = screen.getByTestId("result-card-metrics");
    expect(within(metrics).getByText("Pontos").nextElementSibling).toHaveTextContent("800");
    expect(within(metrics).getByText("Tempo total").nextElementSibling).toHaveTextContent("01:42");
    expect(title.compareDocumentPosition(marks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(marks.compareDocumentPosition(metrics) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("carries no number or date in free play and no marks or metrics it was not given", () => {
    render(<ResultCard game="wordSearch" locale="en" messages={en} score={6} total={8} title="Well done" />);
    expect(screen.queryByTestId("result-card-number")).not.toBeInTheDocument();
    expect(screen.getByTestId("result-card").textContent).not.toMatch(/\d{2}\/\d{2}\/\d{4}/);
    expect(screen.queryByTestId("result-card-marks")).not.toBeInTheDocument();
    expect(screen.queryByTestId("result-card-metrics")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Well done" })).toHaveAccessibleDescription("6 of 8");
  });

  it("enters once only when the game ended in this visit", () => {
    const { rerender } = render(
      <ResultCard game="grid" locale="pt-BR" messages={pt} referenceDate="2026-12-04" score={3} total={9} title="Fim da partida" enter />,
    );
    const card = screen.getByTestId("result-card");
    expect(card).toHaveClass("result-card--enter");
    expect(card).toHaveAttribute("data-reduced-motion", "fade");
    expect(screen.getByRole("heading")).toHaveAttribute("data-feedback", "result");

    rerender(<ResultCard game="grid" locale="pt-BR" messages={pt} referenceDate="2026-12-04" score={3} total={9} title="Fim da partida" />);
    expect(screen.getByTestId("result-card")).not.toHaveClass("result-card--enter");
    expect(screen.getByTestId("result-card")).not.toHaveAttribute("data-reduced-motion");
    expect(screen.getByRole("heading")).not.toHaveAttribute("data-feedback");
  });

  it("shows X for a lost game and reads the summary it is given instead of the score", () => {
    render(
      <ResultCard game="nameGuess" locale="pt-BR" messages={pt} referenceDate="2026-12-04" score="X" total={6} title="Não foi dessa vez" describedBy="summary">
        <p id="summary">Era: TWICE</p>
      </ResultCard>,
    );
    expect(screen.getByTestId("result-card-score")).toHaveTextContent("X/6");
    expect(screen.getByRole("heading")).toHaveAccessibleDescription("Era: TWICE");
  });

  it("reads a lost game as no hit instead of spelling out the X", () => {
    render(<ResultCard game="code" locale="pt-BR" messages={pt} referenceDate="2026-12-04" score="X" total={10} title="Acabaram as tentativas" />);
    expect(screen.getByRole("heading")).toHaveAccessibleDescription("Sem acerto em 10 tentativas");
  });

  it("puts the score before the summary when asked to", () => {
    render(
      <ResultCard game="connections" locale="pt-BR" messages={pt} referenceDate="2026-12-04" score={2} total={4} title="Fim da partida" describedBy="summary" describeScore>
        <p id="summary">Você usou os 4 erros permitidos.</p>
      </ResultCard>,
    );
    expect(screen.getByRole("heading")).toHaveAccessibleDescription("2 de 4 Você usou os 4 erros permitidos.");
  });

  it("sizes the marks row to the marks it has so it stays centered", () => {
    render(<ResultCard game="timeline" locale="pt-BR" messages={pt} referenceDate="2026-12-04" score={1} total={5} title="Você desistiu" marks={[false, true, false, false, false]} />);
    expect(screen.getByTestId("result-card-marks").getAttribute("style")).toContain("--marks: 5");
  });
});
