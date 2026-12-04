import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isNameGuessPuzzle } from "../lib/quiz-types";
import type { NameGuessReserve } from "../components/NameGuess/types";
import { dailyReferenceDate } from "./daily-artifact";

function readReserve(dataDir: string, file: string): NameGuessReserve | undefined {
  try {
    const board: unknown = JSON.parse(readFileSync(join(dataDir, file), "utf8"));
    if (!isNameGuessPuzzle(board)) return undefined;
    return {
      wordLength: board.word_length,
      maxAttempts: board.max_attempts,
      referenceDate: board.reference_date,
      hasHints: (board.target.clues?.hints?.length ?? 0) > 0,
    };
  } catch {
    return undefined;
  }
}

export function nameGuessDailyReserve(
  today: string = dailyReferenceDate(),
  dataDir: string = join(process.cwd(), "public", "data"),
): NameGuessReserve | undefined {
  const main = readReserve(dataDir, "name-guess.daily.json");
  const next = readReserve(dataDir, "next/name-guess.daily.json");
  if (next && next.referenceDate <= today && (!main || (main.referenceDate < today && next.referenceDate > main.referenceDate))) {
    return next;
  }
  return main;
}

export function nameGuessArchiveReserve(
  date: string,
  dataDir: string = join(process.cwd(), "public", "data"),
): NameGuessReserve | undefined {
  return readReserve(dataDir, `name-guess.${date}.json`);
}
