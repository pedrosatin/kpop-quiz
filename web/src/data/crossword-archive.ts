import { CrosswordArtifactError, validateCrosswordDaily, type CrosswordDaily, type CrosswordPuzzle } from "./crossword";

export async function loadCrosswordArchivePuzzle(date: string, baseUrl?: string): Promise<CrosswordPuzzle> {
  const base = baseUrl ?? import.meta.env.BASE_URL;
  const prefix = base.endsWith("/") ? base : `${base}/`;
  const url = `${prefix}data/crossword.${date}.json`;
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    throw new CrosswordArtifactError("invalid");
  }
  if (response.status === 404) throw new CrosswordArtifactError("missing");
  if (!response.ok) throw new CrosswordArtifactError("invalid");
  let daily: CrosswordDaily;
  try {
    daily = await validateCrosswordDaily(await response.json());
  } catch {
    throw new CrosswordArtifactError("invalid");
  }
  if (daily.reference_date !== date) throw new CrosswordArtifactError("invalid");
  if (daily.status !== "ready") throw new CrosswordArtifactError("omitted");
  return daily.puzzle;
}
