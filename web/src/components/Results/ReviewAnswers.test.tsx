import { fireEvent, render, screen, within } from "@testing-library/preact";
import { describe, expect, it } from "vitest";
import { ReviewAnswers } from "./ReviewAnswers";
import { getMessages } from "../../i18n/catalog";
import type { QuestionResult } from "../Quiz/types";

const ptMessages = getMessages("pt-BR");
const enMessages = getMessages("en");

const sampleItems: QuestionResult[] = [
  {
    question: {
      id: "q-1",
      prompt: "Qual grupo lançou Cheer Up?",
      options: [
        { id: "opt-1", label: "TWICE", value: "TWICE", value_type: "group" },
        { id: "opt-2", label: "Red Velvet", value: "Red Velvet", value_type: "group" },
      ],
      answer_option_id: "opt-1",
      explanation: "Cheer Up foi lançado pelo TWICE em 2016.",
      clues_available: [],
      clues_shown: [],
      evidence: [
        {
          fact_base_id: "fb-1",
          locator: "P31",
          revision_id: 123,
          source_key: "domain:wikidata.org",
          source_url: "https://www.wikidata.org/wiki/Q1",
        },
      ],
      play_mode: "standard",
      base_points: 100,
      hint_cost: 15,
      challenge_rating: "medium",
      logical_id: "log-1",
      base_logical_id: "blog-1",
      semantic_id: "sem-1",
      fact_base_ids: ["fb-1"],
      language: "pt-BR",
      type: "release_for_group",
      theme: "history",
      group_ids: ["g-1"],
      reference_date: "2026-01-01",
    },
    selectedOptionId: "opt-1",
    isCorrect: true,
    cluesUsedCount: 0,
  },
  {
    question: {
      id: "q-2",
      prompt: "Qual grupo estreou em 2014?",
      options: [
        { id: "opt-3", label: "Red Velvet", value: "Red Velvet", value_type: "group" },
        { id: "opt-4", label: "BLACKPINK", value: "BLACKPINK", value_type: "group" },
      ],
      answer_option_id: "opt-3",
      explanation: "Red Velvet estreou em agosto de 2014.",
      clues_available: [],
      clues_shown: [],
      evidence: [
        {
          fact_base_id: "fb-2",
          locator: "lead",
          revision_id: 456,
          source_key: "wikipedia:pt",
          source_url: "https://pt.wikipedia.org/wiki/Red_Velvet",
        },
      ],
      play_mode: "standard",
      base_points: 100,
      hint_cost: 15,
      challenge_rating: "medium",
      logical_id: "log-2",
      base_logical_id: "blog-2",
      semantic_id: "sem-2",
      fact_base_ids: ["fb-2"],
      language: "pt-BR",
      type: "formation_year",
      theme: "history",
      group_ids: ["g-1"],
      reference_date: "2026-01-01",
    },
    selectedOptionId: "opt-4",
    isCorrect: false,
    cluesUsedCount: 1,
  },
  {
    question: {
      id: "q-3",
      prompt: "Qual integrante nasceu em 1997?",
      options: [
        { id: "opt-5", label: "Jihyo", value: "Jihyo", value_type: "person" },
        { id: "opt-6", label: "Mina", value: "Mina", value_type: "person" },
      ],
      answer_option_id: "opt-5",
      explanation: "Jihyo nasceu em 1 de fevereiro de 1997.",
      clues_available: [],
      clues_shown: [],
      evidence: [],
      play_mode: "standard",
      base_points: 100,
      hint_cost: 15,
      challenge_rating: "medium",
      logical_id: "log-3",
      base_logical_id: "blog-3",
      semantic_id: "sem-3",
      fact_base_ids: ["fb-3"],
      language: "pt-BR",
      type: "birth_date_or_place",
      theme: "history",
      group_ids: ["g-1"],
      reference_date: "2026-01-01",
    },
    selectedOptionId: null,
    isCorrect: false,
    cluesUsedCount: 0,
  },
];

describe("ReviewAnswers", () => {
  it("renders null when there are no items", () => {
    const { container } = render(<ReviewAnswers items={[]} messages={ptMessages} />);
    expect(container.firstChild).toBeNull();
  });

  it("opens on the wrong answers, with a filter, the source behind Ver fonte and the answers on one line", () => {
    render(<ReviewAnswers items={sampleItems} messages={ptMessages} />);

    expect(screen.getByRole("heading", { level: 3, name: "Suas respostas" })).toBeInTheDocument();
    const wrongOnly = screen.getByRole("button", { name: "Só os erros" });
    const all = screen.getByRole("button", { name: "Todas" });
    expect(screen.getByRole("group", { name: "Mostrar" })).toContainElement(wrongOnly);
    expect(wrongOnly).toHaveAttribute("aria-pressed", "true");
    expect(all).toHaveAttribute("aria-pressed", "false");

    expect(screen.queryByText("1. Qual grupo lançou Cheer Up?")).not.toBeInTheDocument();
    expect(screen.getByText("2. Qual grupo estreou em 2014?")).toBeInTheDocument();
    expect(screen.getByText("3. Qual integrante nasceu em 1997?")).toBeInTheDocument();
    expect(screen.getAllByText("Não foi dessa vez.")).toHaveLength(2);
    expect(screen.getByText("Sem resposta")).toBeInTheDocument();
    expect(screen.getByText("Jihyo")).toBeInTheDocument();
    expect(screen.getAllByText("Ver fonte")).toHaveLength(2);
    const second = screen.getByText("2. Qual grupo estreou em 2014?").closest("li")!;
    const details = within(second).getByText("Ver fonte").closest("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getByText("Red Velvet estreou em agosto de 2014.")).toBeInTheDocument();
    expect(details).toHaveTextContent("CC BY-SA 4.0");
    const wikipediaLink = within(details).getByRole("link", { name: /^Abrir fonte · Wikipédia em português · / });
    expect(wikipediaLink).toHaveAttribute("href", "https://pt.wikipedia.org/wiki/Red_Velvet");
    expect(wikipediaLink).toHaveAttribute("rel", "noopener noreferrer");

    fireEvent.click(all);
    expect(all).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("1. Qual grupo lançou Cheer Up?")).toBeInTheDocument();
    expect(screen.getByText("Você acertou.")).toBeInTheDocument();
    const first = screen.getByText("1. Qual grupo lançou Cheer Up?").closest("li")!;
    expect(within(first).queryByText("Resposta correta:")).not.toBeInTheDocument();
    expect(within(first).getByRole("link", { name: /^Abrir fonte · Wikidata · / })).toHaveAttribute(
      "href",
      "https://www.wikidata.org/wiki/Q1",
    );
    expect(screen.queryByTestId("review-report")).not.toBeInTheDocument();
  });

  it("offers no filter when every answer has the same verdict", () => {
    render(<ReviewAnswers items={sampleItems.slice(0, 1)} messages={ptMessages} />);
    expect(screen.queryByTestId("review-filter")).not.toBeInTheDocument();
    expect(screen.getByText("1. Qual grupo lançou Cheer Up?")).toBeInTheDocument();
  });

  it("reports one answer with the sources of that question only, never the player's answer", () => {
    render(
      <ReviewAnswers
        items={sampleItems}
        messages={ptMessages}
        locale="pt-BR"
        report={{ game: "quiz", referenceDate: "2026-01-01", puzzleId: "session-1" }}
      />,
    );
    expect(screen.getByText(ptMessages.reportAnswer.notice)).toBeInTheDocument();
    const links = screen.getAllByTestId("review-report");
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAccessibleName("Esta resposta está errada?");
    expect(links[0]).toHaveAccessibleDescription(ptMessages.reportAnswer.notice);
    const body = new URL(links[0]!.getAttribute("href")!).searchParams.get("body")!;
    expect(body).toContain("puzzle_id: `session-1`");
    expect(body).toContain("https://pt.wikipedia.org/wiki/Red_Velvet");
    expect(body).not.toContain("https://www.wikidata.org/wiki/Q1");
    expect(body).not.toContain("BLACKPINK");
  });

  it("names the project of a source URL it does not link", () => {
    const item = sampleItems[0]!;
    const evidence = [{ ...item.question.evidence[0]!, locator: "wikipedia:en:pageid=1:revid=8#wikitext[0:4]", revision_id: 8, source_url: "https://user:secret@en.wikipedia.org/w/index.php?oldid=8" }];
    render(<ReviewAnswers items={[{ ...item, question: { ...item.question, evidence } }]} messages={ptMessages} />);
    expect(screen.getByText("Wikipédia, na caixa de informações do artigo.")).toHaveAttribute(
      "title",
      "wikipedia:en:pageid=1:revid=8#wikitext[0:4]",
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/revisão\s+8/);
  });

  it("renders properly with English labels", () => {
    render(<ReviewAnswers items={sampleItems.slice(0, 2)} messages={enMessages} />);

    expect(screen.getByRole("heading", { level: 3, name: "Your answers" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Only mistakes" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "All" }));
    expect(screen.getByText("Correct.")).toBeInTheDocument();
    expect(screen.getAllByText("Your answer:")).toHaveLength(2);
    expect(screen.getByText("Correct answer:")).toBeInTheDocument();
    expect(screen.getAllByText("View source")).toHaveLength(2);
  });

  it("renders image thumbnail and full credits for questions with licensed media", () => {
    const itemWithMedia: QuestionResult = {
      ...sampleItems[0]!,
      question: {
        ...sampleItems[0]!.question,
        media: {
          asset_url: "https://upload.wikimedia.org/wikipedia/commons/thumb/a/a1/Twice_photo.jpg/960px-Twice_photo.jpg",
          source_url: "https://commons.wikimedia.org/wiki/File:Twice_photo.jpg",
          creator: "Dispatch",
          license_name: "CC BY 3.0",
          license_url: "https://creativecommons.org/licenses/by/3.0/",
          subject_qid: "Q21461452",
          verified_at: "2026-01-15",
          transformations: ["crop 4:5", "resize 960x1200"],
        },
      },
    };

    render(<ReviewAnswers items={[itemWithMedia]} messages={ptMessages} />);

    const image = screen.getByRole("img");
    expect(image).toHaveAttribute("src", itemWithMedia.question.media!.asset_url);
    expect(screen.getByText(/Foto: Dispatch/)).toBeInTheDocument();

    const licenseLink = screen.getByRole("link", { name: "CC BY 3.0" });
    expect(licenseLink).toHaveAttribute("href", "https://creativecommons.org/licenses/by/3.0/");
    expect(licenseLink).toHaveAttribute("rel", "noopener noreferrer");

    const sourceLink = screen.getByRole("link", { name: "Fonte da imagem" });
    expect(sourceLink).toHaveAttribute("href", "https://commons.wikimedia.org/wiki/File:Twice_photo.jpg");
    expect(sourceLink).toHaveAttribute("rel", "noopener noreferrer");
  });
});
