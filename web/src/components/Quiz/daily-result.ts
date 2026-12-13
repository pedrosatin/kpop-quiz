import { ISO_DATE_PATTERN, isIntegerInRange, isRecord, matchesPattern } from "../../lib/guards";
import { readLocalStorage, setLocalStorageItem } from "../../lib/local-storage";
import type { PlayMode } from "../../lib/quiz-types";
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
  play_mode: PlayMode;
  results: boolean[];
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

function isPlayMode(value: unknown): value is PlayMode {
  return value === "assisted" || value === "standard" || value === "expert";
}

function isBooleanList(value: unknown): value is boolean[] {
  return Array.isArray(value) && value.every((item) => typeof item === "boolean");
}

/** Parse a stored placar; null when the payload is missing fields or corrupted. */
export function parseQuizDailyResult(raw: unknown): QuizDailyResult | null {
  if (!isRecord(raw)) return null;
  if (raw.schema_version !== QUIZ_DAILY_RESULT_SCHEMA) return null;
  if (!matchesPattern(raw.reference_date, ISO_DATE_PATTERN)) return null;
  if (!isPlayMode(raw.play_mode)) return null;
  if (!isIntegerInRange(raw.correct_count, 0)) return null;
  if (!isIntegerInRange(raw.total_questions, 1)) return null;
  if (raw.correct_count > raw.total_questions) return null;
  if (!isBooleanList(raw.results) || raw.results.length !== raw.total_questions) return null;
  if (raw.results.filter(Boolean).length !== raw.correct_count) return null;
  if (!isFiniteNumber(raw.score)) return null;
  if (!isFiniteNumber(raw.elapsed_seconds) || raw.elapsed_seconds < 0) return null;
  if (!isIntegerInRange(raw.clues_used_count, 0)) return null;
  return {
    schema_version: QUIZ_DAILY_RESULT_SCHEMA,
    reference_date: raw.reference_date,
    play_mode: raw.play_mode,
    results: [...raw.results],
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
  const results = save.history.map((entry) => entry.is_correct);
  const correct = results.filter(Boolean).length;
  const clues = save.history.reduce((count, entry) => count + entry.clues_used_count, 0);
  return {
    schema_version: QUIZ_DAILY_RESULT_SCHEMA,
    reference_date: referenceDate,
    play_mode: save.play_mode,
    results,
    correct_count: correct,
    total_questions: total,
    score: save.score,
    elapsed_seconds: save.elapsed_seconds,
    clues_used_count: clues,
  };
}

function parseStoredPlacar(value: string, referenceDate: string): QuizDailyResult | null {
  try {
    const parsed = parseQuizDailyResult(JSON.parse(value));
    return parsed && parsed.reference_date === referenceDate ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Placar of the daily Quiz for `referenceDate`. Prefers the dedicated key;
 * otherwise derives one from the earliest finished progress save of that date
 * (any language or mode) so it stays aligned with the match counted in stats.
 */
export function loadQuizDailyResult(referenceDate: string): QuizDailyResult | null {
  const read = readLocalStorage(quizDailyResultStorageKey(referenceDate));
  if (read.status === "unavailable") return null;
  if (read.value !== null) {
    const parsed = parseStoredPlacar(read.value, referenceDate);
    if (parsed) return parsed;
  }

  const finished = listQuizProgressSaves()
    .filter((save) =>
      save.theme === "daily"
      && save.machine_state === "results"
      && dailySeedDate(save.session) === referenceDate)
    .toSorted((a, b) => a.started_at_ms - b.started_at_ms);
  for (const save of finished) {
    const derived = resultFromProgressSave(save, referenceDate);
    if (derived) return derived;
  }
  return null;
}

/** Persist the day's first placar. Keeps an existing valid record for the same date. */
export function saveQuizDailyResult(result: QuizDailyResult): QuizDailyResultWriteResult {
  const key = quizDailyResultStorageKey(result.reference_date);
  const existing = readLocalStorage(key);
  if (existing.status === "unavailable") return "unavailable";
  if (existing.value !== null && parseStoredPlacar(existing.value, result.reference_date)) {
    return "ok";
  }
  return setLocalStorageItem(key, JSON.stringify(result)) ? "ok" : "unavailable";
}

/** Build and store the placar from a finished daily round. */
export function recordQuizDailyResult(input: {
  referenceDate: string;
  playMode: PlayMode;
  results: boolean[];
  correctCount: number;
  totalQuestions: number;
  score: number;
  elapsedSeconds: number;
  cluesUsedCount: number;
}): QuizDailyResultWriteResult {
  return saveQuizDailyResult({
    schema_version: QUIZ_DAILY_RESULT_SCHEMA,
    reference_date: input.referenceDate,
    play_mode: input.playMode,
    results: [...input.results],
    correct_count: input.correctCount,
    total_questions: input.totalQuestions,
    score: input.score,
    elapsed_seconds: input.elapsedSeconds,
    clues_used_count: input.cluesUsedCount,
  });
}
