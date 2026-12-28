import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getMessages } from "../../i18n/catalog";
import type { Locale, PlayMode, QuizSession } from "../../lib/quiz-types";
import { isQuizSession } from "../../lib/quiz-types";
import { HintTray } from "./HintTray";
import { QuestionCard } from "./QuestionCard";

const DATA_DIR = join(import.meta.dirname, "../../../public/data");

interface ManifestEntry {
  path: string;
}

interface Manifest {
  sessions: Record<string, ManifestEntry>;
}

/** The 18 sessions the quiz-clues E2E matrix walks (locale × mode × scenario). */
const PUBLISHED_KEYS: readonly { key: string; dir: string; locale: Locale; mode: PlayMode }[] = [
  ...(["assisted", "standard", "expert"] as const).flatMap((mode) =>
    (["pt-BR", "en"] as const).flatMap((locale) => [
      { key: `daily.${locale}.${mode}`, dir: DATA_DIR, locale, mode },
      { key: `daily.${locale}.${mode}`, dir: join(DATA_DIR, "next"), locale, mode },
      { key: `decade.2000.${locale}.${mode}`, dir: DATA_DIR, locale, mode },
    ]),
  ),
];

function readManifest(dir: string): Manifest {
  return JSON.parse(readFileSync(join(dir, "manifest-v2.json"), "utf-8")) as Manifest;
}

function loadSession(dir: string, key: string): QuizSession {
  const manifest = readManifest(dir);
  const entry = manifest.sessions[key];
  if (!entry) throw new Error(`manifest in ${dir} has no session ${key}`);
  const payload: unknown = JSON.parse(readFileSync(join(dir, entry.path), "utf-8"));
  if (!isQuizSession(payload)) throw new Error(`session ${key} in ${dir} failed isQuizSession`);
  return payload;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

type PublishedQuestion = QuizSession["questions"][number];

function renderQuestion(question: PublishedQuestion, locale: Locale, mode: PlayMode) {
  const messages = getMessages(locale);
  const onRevealClue = vi.fn<() => void>();
  const renderTray = (revealedClues: string[]) => (
    <HintTray
      questionId={question.id}
      playMode={mode}
      cluesAvailable={question.clues_available}
      cluesShown={question.clues_shown}
      revealedClues={revealedClues}
      hintCost={question.hint_cost}
      answered={false}
      onRevealClue={onRevealClue}
      messages={messages}
    />
  );
  render(
    <QuestionCard
      prompt={question.prompt}
      options={question.options}
      selectedOptionId={null}
      onSelectOption={vi.fn<(id: string) => void>()}
      answered={false}
      correctOptionId={question.answer_option_id}
      legendLabel={messages.chooseAnswer}
    >
      {renderTray([])}
    </QuestionCard>,
  );
  const answer = question.options.find((option) => option.id === question.answer_option_id);
  if (!answer) throw new Error(`Missing answer for question ${question.id}`);
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(question.prompt);
  expect(screen.getByText(answer.label, { ignore: "script, style, .option-key" })).toBeInTheDocument();
  return { renderTray, onRevealClue };
}

const clueButton = /pista|clue/i;

const publishedSessions = PUBLISHED_KEYS.map(({ key, dir, locale, mode }) => ({
  label: dir.endsWith("next") ? `next/${key}` : key,
  locale,
  mode,
  session: loadSession(dir, key),
}));

const publishedQuestions = publishedSessions.flatMap(({ label, locale, mode, session }) =>
  session.questions.map((question) => ({ label, locale, mode, question })),
);

describe("published quiz sessions: clue, notice, cost and answer", () => {
  it("lists the 18 sessions the pairwise matrix covers", () => {
    expect(PUBLISHED_KEYS).toHaveLength(18);
    for (const { key, dir } of PUBLISHED_KEYS) {
      expect(existsSync(join(dir, "manifest-v2.json")), `${dir} manifest`).toBe(true);
      expect(readManifest(dir).sessions[key], `${dir} ${key}`).toBeDefined();
    }
  });

  it.each(publishedSessions)("$label publishes questions for the requested locale and mode", ({ session, locale, mode }) => {
    expect(session.config.language).toBe(locale);
    expect(session.config.play_mode).toBe(mode);
    expect(session.questions.length).toBeGreaterThan(0);
  });

  it.each(publishedQuestions.filter(({ mode }) => mode === "expert"))(
    "$label: question $question.id hides the clue tray in expert mode",
    ({ locale, question }) => {
      renderQuestion(question, locale, "expert");
      expect(question.clues_available).toEqual([]);
      expect(screen.queryByTestId("quiz-no-clue")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: clueButton })).not.toBeInTheDocument();
    },
  );

  it.each(publishedQuestions.filter(({ mode, question }) => mode !== "expert" && question.clues_available.length === 0))(
    "$label: question $question.id shows the missing clue notice",
    ({ locale, mode, question }) => {
      renderQuestion(question, locale, mode);
      expect(question.clues_available).toEqual([]);
      expect(screen.getByTestId("quiz-no-clue")).toHaveTextContent(
        locale === "pt-BR" ? "Sem pista nesta pergunta." : "No clue for this question.",
      );
      expect(screen.queryByRole("button", { name: clueButton })).not.toBeInTheDocument();
    },
  );

  it.each(publishedQuestions.filter(({ mode, question }) => mode === "standard" && question.clues_available.length > 0))(
    "$label: question $question.id shows the cost and reveals the clue in standard mode",
    ({ locale, question }) => {
      const clue = question.clues_available[0];
      if (!clue) throw new Error(`Missing clue for question ${question.id}`);
      const { renderTray, onRevealClue } = renderQuestion(question, locale, "standard");
      const name = locale === "pt-BR"
        ? `Ver pista (-${question.hint_cost} pontos)`
        : `Show clue (-${question.hint_cost} points)`;
      expect(screen.queryByTestId("quiz-no-clue")).not.toBeInTheDocument();
      expect(screen.queryByText(clue.text)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name }));
      expect(onRevealClue).toHaveBeenCalledOnce();
      // The parent stores the clue id after the reveal action.
      cleanup();
      render(renderTray([clue.id]));
      expect(screen.getByText(clue.text)).toBeInTheDocument();
    },
  );

  it.each(publishedQuestions.filter(({ mode, question }) => mode === "assisted" && question.clues_available.length > 0))(
    "$label: question $question.id shows the clue in assisted mode",
    ({ locale, question }) => {
      const clue = question.clues_available[0];
      if (!clue) throw new Error(`Missing clue for question ${question.id}`);
      renderQuestion(question, locale, "assisted");
      expect(screen.queryByTestId("quiz-no-clue")).not.toBeInTheDocument();
      expect(screen.getByText(clue.text)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: clueButton })).not.toBeInTheDocument();
    },
  );
});
