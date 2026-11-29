import { afterEach, beforeEach, describe, expect, it } from "vitest";
import dailyPtSession from "../../tests/fixtures/session.daily.pt-BR.standard.8c1ff312324883f8b724318e6bf7c132293eb9ee53ff8f8e0e5c2072562738f4.json";
import {
  loadQuizDailyResult,
  parseQuizDailyResult,
  QUIZ_DAILY_RESULT_SCHEMA,
  quizDailyResultStorageKey,
  recordQuizDailyResult,
  saveQuizDailyResult,
  type QuizDailyResult,
} from "./daily-result";
import { buildQuizProgressSave, saveQuizProgress } from "./storage";
import type { QuizSession } from "../../lib/quiz-types";
import { dailySeedDate } from "./daily-seed";

const session = dailyPtSession as QuizSession;
const today = dailySeedDate(session)!;

function placar(overrides: Partial<QuizDailyResult> = {}): QuizDailyResult {
  return {
    schema_version: QUIZ_DAILY_RESULT_SCHEMA,
    reference_date: today,
    correct_count: 5,
    total_questions: 10,
    score: 500,
    elapsed_seconds: 90,
    clues_used_count: 1,
    ...overrides,
  };
}

describe("parseQuizDailyResult", () => {
  it("accepts a valid placar", () => {
    expect(parseQuizDailyResult(placar())).toEqual(placar());
  });

  it("rejects corrupted or legacy-shaped payloads", () => {
    expect(parseQuizDailyResult(null)).toBeNull();
    expect(parseQuizDailyResult({ ...placar(), schema_version: "other" })).toBeNull();
    expect(parseQuizDailyResult({ ...placar(), reference_date: "29-11-2026" })).toBeNull();
    expect(parseQuizDailyResult({ ...placar(), correct_count: 11 })).toBeNull();
    expect(parseQuizDailyResult({ ...placar(), total_questions: 0 })).toBeNull();
    expect(parseQuizDailyResult({ ...placar(), score: Number.NaN })).toBeNull();
    expect(parseQuizDailyResult({ correct_count: 5 })).toBeNull();
  });
});

describe("quiz daily result storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("round-trips a placar by reference date", () => {
    expect(recordQuizDailyResult({
      referenceDate: today,
      correctCount: 7,
      totalQuestions: 10,
      score: 700,
      elapsedSeconds: 120,
      cluesUsedCount: 0,
    })).toBe("ok");
    expect(loadQuizDailyResult(today)).toEqual(placar({
      correct_count: 7,
      score: 700,
      elapsed_seconds: 120,
      clues_used_count: 0,
    }));
    expect(localStorage.getItem(quizDailyResultStorageKey(today))).toContain(QUIZ_DAILY_RESULT_SCHEMA);
  });

  it("does not treat yesterday's placar as today's", () => {
    const yesterday = "2026-11-28";
    saveQuizDailyResult(placar({ reference_date: yesterday, correct_count: 10, score: 1000 }));
    expect(loadQuizDailyResult(today)).toBeNull();
    expect(loadQuizDailyResult(yesterday)?.correct_count).toBe(10);
  });

  it("ignores a corrupted dedicated key and falls back to a finished progress save", () => {
    localStorage.setItem(quizDailyResultStorageKey(today), "{not-json");
    const total = session.questions.length;
    saveQuizProgress(buildQuizProgressSave({
      session,
      sessionSource: "published",
      locale: "pt-BR",
      playMode: "standard",
      theme: "daily",
      decades: [],
      timerEnabled: false,
      machineState: "results",
      questionIndex: total - 1,
      selectedId: null,
      timedOut: false,
      score: 300,
      revealedClues: [],
      history: session.questions.map((question, index) => ({
        question,
        selectedOptionId: question.answer_option_id,
        isCorrect: index < 3,
        cluesUsedCount: 0,
      })),
      questionDeadlineMs: null,
      startedAtMs: Date.now(),
      elapsedSeconds: 42,
      gaveUp: false,
      replayNotice: null,
    }));

    expect(loadQuizDailyResult(today)).toEqual({
      schema_version: QUIZ_DAILY_RESULT_SCHEMA,
      reference_date: today,
      correct_count: 3,
      total_questions: total,
      score: 300,
      elapsed_seconds: 42,
      clues_used_count: 0,
    });
  });
});
