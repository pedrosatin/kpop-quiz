import {
  STRANDS_SCHEMA_VERSION,
  isStrandsPuzzle,
  type StrandsPuzzle,
} from "../lib/strands-types";
import { isRecord } from "../lib/guards";
import { loadArchiveBoard } from "./archive-loader";
import {
  canonicalJson,
  dailyReferenceDate,
  dataUrl,
  isMissingDailyResponse,
  loadNextDailyWhenMissing,
  nextDataUrl,
  noteDailyBoard,
  preferNextDaily,
  sha256Hex,
} from "./daily-artifact";
import { preferredDailyOrigin } from "./published-daily-dates";

export type StrandsArtifactKind = "missing" | "invalid" | "incompatible" | "offline";

export class StrandsArtifactError extends Error {
  constructor(public readonly kind: StrandsArtifactKind) {
    super(`Strands artifact ${kind}`);
  }
}

const FILENAME = "strands.daily.json";

/**
 * Recomputes puzzle_id as SHA-256 of the payload without puzzle_id, matching
 * kpop_scraping.strands_schema.compute_strands_puzzle_id.
 */
export async function verifyStrandsIdentity(puzzle: StrandsPuzzle): Promise<StrandsPuzzle> {
  const { puzzle_id: _ignored, ...content } = puzzle;
  const hash = await sha256Hex(new TextEncoder().encode(JSON.stringify(canonicalJson(content))));
  if (hash !== puzzle.puzzle_id) throw new StrandsArtifactError("invalid");
  return puzzle;
}

function refusePayload(payload: unknown): never {
  if (
    isRecord(payload)
    && Object.hasOwn(payload, "schema_version")
    && payload.schema_version !== STRANDS_SCHEMA_VERSION
  ) {
    throw new StrandsArtifactError("incompatible");
  }
  throw new StrandsArtifactError("invalid");
}

/**
 * Loads the daily Strands artifact. Prefers data/ when its reference_date is
 * today; after midnight in America/Sao_Paulo, a 404 on the main file falls
 * back to data/next/ via loadNextDailyWhenMissing.
 */
export async function loadStrandsPuzzle(
  baseUrl?: string,
  today: string = dailyReferenceDate(),
): Promise<StrandsPuzzle> {
  const effectiveBaseUrl = baseUrl ?? import.meta.env.BASE_URL;
  const origin = preferredDailyOrigin(today);

  if (origin === "next" || origin === "main") {
    const url = origin === "next"
      ? nextDataUrl(FILENAME, effectiveBaseUrl)
      : dataUrl(FILENAME, effectiveBaseUrl);
    try {
      const response = await fetch(url);
      if (!isMissingDailyResponse(response) && response.ok) {
        const payload: unknown = await response.json();
        if (isStrandsPuzzle(payload) && payload.reference_date === today) {
          return verifyStrandsIdentity(noteDailyBoard(payload, payload.reference_date, today));
        }
      }
    } catch (error) {
      if (error instanceof StrandsArtifactError) throw error;
    }
  }

  const targetUrl = dataUrl(FILENAME, effectiveBaseUrl);

  let response: Response;
  try {
    response = await fetch(targetUrl);
  } catch {
    throw new StrandsArtifactError("offline");
  }

  if (isMissingDailyResponse(response)) {
    const fromNext = await loadNextDailyWhenMissing(FILENAME, effectiveBaseUrl, isStrandsPuzzle, today);
    if (fromNext) return verifyStrandsIdentity(fromNext);
    throw new StrandsArtifactError("missing");
  }
  if (!response.ok) throw new StrandsArtifactError("invalid");

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new StrandsArtifactError("invalid");
  }

  if (!isStrandsPuzzle(payload)) refusePayload(payload);

  const chosen = await preferNextDaily(payload, FILENAME, effectiveBaseUrl, isStrandsPuzzle, today);
  return verifyStrandsIdentity(chosen);
}


/** Dated board of an archived day (`strands.<date>.json`). */
export async function loadStrandsArchivePuzzle(date: string, baseUrl?: string) {
  return loadArchiveBoard("strands", date, isStrandsPuzzle, StrandsArtifactError, baseUrl);
}
