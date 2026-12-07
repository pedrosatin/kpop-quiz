import {
  isWordSearchPuzzle,
  type WordSearchPuzzle,
} from "../lib/word-search-types";
import { loadArchiveBoard } from "./archive-loader";
import { dailyReferenceDate, loadDailyBoard } from "./daily-artifact";

export class WordSearchArtifactError extends Error {
  constructor(public readonly kind: "missing" | "invalid") {
    super(`Word search artifact ${kind}`);
  }
}

/** Carrega o artefato diário de caça-palavras temático. */
export function loadWordSearchPuzzle(
  baseUrl?: string,
  today: string = dailyReferenceDate(),
): Promise<WordSearchPuzzle> {
  return loadDailyBoard({
    filename: "word-search.daily.json",
    guard: isWordSearchPuzzle,
    ErrorType: WordSearchArtifactError,
    baseUrl,
    today,
  });
}

/** Dated board of an archived day (`word-search.<date>.json`). */
export function loadWordSearchArchivePuzzle(date: string, baseUrl?: string): Promise<WordSearchPuzzle> {
  return loadArchiveBoard("wordSearch", date, isWordSearchPuzzle, WordSearchArtifactError, baseUrl);
}
