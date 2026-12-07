import {
  isNameGuessPuzzle,
  type NameGuessPuzzle,
} from "../lib/quiz-types";
import { loadArchiveBoard } from "./archive-loader";
import { dailyReferenceDate, loadDailyBoard } from "./daily-artifact";

export class NameGuessArtifactError extends Error {
  constructor(public readonly kind: "missing" | "invalid") {
    super(`Name guess artifact ${kind}`);
  }
}

/** Carrega o artefato diário de adivinhação de nomes. */
export function loadNameGuessPuzzle(
  baseUrl?: string,
  today: string = dailyReferenceDate(),
): Promise<NameGuessPuzzle> {
  return loadDailyBoard({
    filename: "name-guess.daily.json",
    guard: isNameGuessPuzzle,
    ErrorType: NameGuessArtifactError,
    baseUrl,
    today,
  });
}

/** Dated board of an archived day (`name-guess.<date>.json`). */
export function loadNameGuessArchivePuzzle(date: string, baseUrl?: string): Promise<NameGuessPuzzle> {
  return loadArchiveBoard("nameGuess", date, isNameGuessPuzzle, NameGuessArtifactError, baseUrl);
}
