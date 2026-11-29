import { ISO_DATE_PATTERN, isIntegerInRange, isRecord, matchesPattern } from "../../lib/guards";
import { readLocalStorage, setLocalStorageItem } from "../../lib/local-storage";
import { dailySeedDate } from "./daily-seed";
import { listQuizProgressSaves, type QuizProgressSave } from "./storage";

export const QUIZ_DAILY_RESULT_SCHEMA = "kpop-quiz-daily-result-v1" as const;

/** Prefix for the locale-independent daily Quiz placar: `${prefix}${YYYY-MM-DD}`. */
export const QUIZ_DAILY_RESULT_STORAGE_PREFIX = "kpop-quiz-daily-result-";

/**
 * Compact placar of one finished daily Quiz, keyed by reference date (ADR 030).
 * Independent of language and mode so the home and the finished daily screen
 * can show it after a locale switch.
 */
export type QuizDailyResult = {
  schema_version: typeof QUIZ_DAILY_RESULT_SCHEMA;
  reference_date: string;
  correct_count: number;
  total_questions: number;
  score: number;
  elapsed_seconds: number;
  clues_used_count: number;
};

export type QuizDailyResultWriteResult = "ok" | "unavailable";

export function quizDailyResultStorageKey(referenceDate: string): string {
  return `${QUIZ_DAILY_RESULT_STORAGE_PREFIX}${referenceDate}`;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Parse a stored placar; null when the payload is missing fields or corrupted. */
export function parseQuizDailyResult(raw: unknown): QuizDailyResult | null {
  if (!isRecord(raw)) return null;
  if (raw.schema_version !== QUIZ_DAILY_RESULT_SCHEMA) return null;
  if (!matchesPattern(raw.reference_date, ISO_DATE_PATTERN)) return null;
  if (!isIntegerInRange(raw.correct_count, 0)) return null;
  if (!isIntegerInRange(raw.total_questions, 1)) return null;
  if (raw.correct_count > raw.total_questions) return null;
  if (!isFiniteNumber(raw.score)) return null;
  if (!isFiniteNumber(raw.elapsed_seconds) || raw.elapsed_seconds < 0) return null;
  if (!isIntegerInRange(raw.clues_used_count, 0)) return null;
  return {
    schema_version: QUIZ_DAILY_RESULT_SCHEMA,
    reference_date: raw.reference_date,
    correct_count: raw.correct_count,
    total_questions: raw.total_questions,
    score: raw.score,
    elapsed_seconds: raw.elapsed_seconds,
    clues_used_count: raw.clues_used_count,
  };
}

function resultFromProgressSave(save: QuizProgressSave, referenceDate: string): QuizDailyResult | null {
  const total = save.session.questions.length;
  if (total < 1 || save.history.length !== total) return null;
  const correct = save.history.reduce((count, entry) => count + (entry.is_correct ? 1 : 0), 0);
  const clues = save.history.reduce((count, entry) => count + entry.clues_used_count, 0);
  return {
    schema_version: QUIZ_DAILY_RESULT_SCHEMA,
    reference_date: referenceDate,
    correct_count: correct,
    total_questions: total,
    score: save.score,
    elapsed_seconds: save.elapsed_seconds,
    clues_used_count: clues,
  };
}

/**
 * Placar of the daily Quiz for `referenceDate`. Prefers the dedicated key;
 * otherwise derives one from any finished progress save of that date (any
 * language or mode) so a locale switch still finds today's score after an
 * older finish that only wrote the progress slot.
 */
export function loadQuizDailyResult(referenceDate: string): QuizDailyResult | null {
  const read = readLocalStorage(quizDailyResultStorageKey(referenceDate));
  if (read.status === "unavailable") return null;
  if (read.value !== null) {
    let parsed: QuizDailyResult | null = null;
    try {
      parsed = parseQuizDailyResult(JSON.parse(read.value));
    } catch {
      parsed = null;
    }
    if (parsed && parsed.reference_date === referenceDate) return parsed;
  }

  const finished = listQuizProgressSaves()
    .filter((save) =>
      save.theme === "daily"
      && save.machine_state === "results"
      && dailySeedDate(save.session) === referenceDate)
    .sort((a, b) => b.started_at_ms - a.started_at_ms);
  for (const save of finished) {
    const derived = resultFromProgressSave(save, referenceDate);
    if (derived) return derived;
  }
  return null;
}

/** Persist the day's placar. Overwrites an earlier write for the same date. */
export function saveQuizDailyResult(result: QuizDailyResult): QuizDailyResultWriteResult {
  const key = quizDailyResultStorageKey(result.reference_date);
  return setLocalStorageItem(key, JSON.stringify(result)) ? "ok" : "unavailable";
}

/** Build and store the placar from a finished daily round. */
export function recordQuizDailyResult(input: {
  referenceDate: string;
  correctCount: number;
  totalQuestions: number;
  score: number;
  elapsedSeconds: number;
  cluesUsedCount: number;
}): QuizDailyResultWriteResult {
  return saveQuizDailyResult({
    schema_version: QUIZ_DAILY_RESULT_SCHEMA,
    reference_date: input.referenceDate,
    correct_count: input.correctCount,
    total_questions: input.totalQuestions,
    score: input.score,
    elapsed_seconds: input.elapsedSeconds,
    clues_used_count: input.cluesUsedCount,
  });
}
