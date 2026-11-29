import type {  Messages  } from "../../i18n/catalog-types";
import { quizScoreBand, type QuizScoreBand } from "./score-band";

/** Catalog line for a finished Quiz's correct-answer band. */
export function quizScoreReading(messages: Messages, correct: number, total: number): string {
  return quizScoreReadingForBand(messages, quizScoreBand(correct, total));
}

export function quizScoreReadingForBand(messages: Messages, band: QuizScoreBand): string {
  switch (band) {
    case "low":
      return messages.quizScoreReadingLow;
    case "mid":
      return messages.quizScoreReadingMid;
    case "high":
      return messages.quizScoreReadingHigh;
    case "perfect":
      return messages.quizScoreReadingPerfect;
  }
}
