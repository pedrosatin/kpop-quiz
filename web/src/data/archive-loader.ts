import { archiveFilename, type ArchiveGame } from "../lib/daily-archive";
import { isMissingDailyResponse } from "./daily-artifact";

function dataUrl(filename: string, baseUrl: string): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return `${base}data/${filename}`;
}

/**
 * Load a dated archive board (`<prefix>.<date>.json`). `guard` confirms the
 * payload shape; the board must declare `reference_date` equal to `date`.
 */
export async function loadArchiveBoard<T extends { reference_date: string }>(
  game: ArchiveGame,
  date: string,
  guard: (value: unknown) => value is T,
  ErrorType: new (kind: "missing" | "invalid") => Error,
  baseUrl?: string,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(dataUrl(archiveFilename(game, date), baseUrl ?? import.meta.env.BASE_URL));
  } catch {
    throw new ErrorType("invalid");
  }
  if (isMissingDailyResponse(response)) throw new ErrorType("missing");
  if (!response.ok) throw new ErrorType("invalid");
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ErrorType("invalid");
  }
  if (!guard(payload) || payload.reference_date !== date) {
    throw new ErrorType("invalid");
  }
  return payload;
}
