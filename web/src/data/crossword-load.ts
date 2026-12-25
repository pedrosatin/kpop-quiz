import {
  dailyReferenceDate,
  dataUrl as buildDataUrl,
  nextDataUrl,
  preferredDailyDates,
  tryPreferredDailyLoad,
} from "./daily-artifact";
import {
  CROSSWORD_DATA_FILE,
  CROSSWORD_MAX_ENTRIES,
  CROSSWORD_MIN_ENTRIES,
  CROSSWORD_PUBLICATION_KEYS,
  CROSSWORD_PUBLICATION_VERSION,
  CrosswordArtifactError,
  crosswordPublicationFile,
  validateCrosswordDaily,
  type CrosswordDaily,
  type CrosswordPuzzle,
} from "./crossword";

function hasKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const own = Object.keys(value);
  return own.length === keys.length && keys.every((key) => own.includes(key));
}

function ensure(condition: unknown): asserts condition {
  if (!condition) throw new CrosswordArtifactError("invalid");
}

function isText(value: unknown): value is string {
  return typeof value === "string";
}

function isQidList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

function dataUrl(baseUrl: string): string {
  return buildDataUrl(CROSSWORD_DATA_FILE, baseUrl);
}

async function fetchValidated<T>(url: string, validate: (value: unknown) => T | Promise<T>, signal?: AbortSignal): Promise<T | null | "invalid"> {
  try {
    const response = await fetch(url, signal ? { signal } : undefined);
    if (response.status === 404) return null;
    if (!response.ok) return "invalid";
    return await validate(await response.json());
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    return "invalid";
  }
}

function validateCrosswordRecord(value: unknown, referenceDate: string): "played" | "omitted" {
  ensure(hasKeys(value, CROSSWORD_PUBLICATION_KEYS));
  ensure(value.schema_version === CROSSWORD_PUBLICATION_VERSION && value.reference_date === referenceDate);
  ensure(value.source === "daily" || value.source === "pilot");
  const { state, qids } = value;
  ensure(isQidList(qids));
  if (state === "played") {
    ensure(qids.length >= CROSSWORD_MIN_ENTRIES && qids.length <= CROSSWORD_MAX_ENTRIES);
  } else {
    ensure(state === "omitted" && qids.length === 0 && isText(value.reason));
  }
  return state;
}

async function loadBakedCrossword(
  base: string,
  today: string,
  signal?: AbortSignal,
): Promise<CrosswordPuzzle | null> {
  return tryPreferredDailyLoad(async () => {
    const { preferredDailyPath } = await preferredDailyDates();
    const relative = preferredDailyPath(CROSSWORD_DATA_FILE, today);
    if (!relative) return null;
    const prefix = base.endsWith("/") ? base : `${base}/`;
    const daily = await fetchValidated(`${prefix}data/${relative}`, validateCrosswordDaily, signal);
    if (!daily || daily === "invalid" || daily.reference_date !== today) return null;
    if (daily.status !== "ready") return null;
    return daily.puzzle;
  }, signal);
}

export async function loadCrosswordPuzzle(
  baseUrl?: string,
  signal?: AbortSignal,
  today: string = dailyReferenceDate(),
): Promise<CrosswordPuzzle> {
  const base = baseUrl ?? import.meta.env.BASE_URL;
  const isToday = (c: CrosswordDaily | null | "invalid"): c is CrosswordDaily => !!c && c !== "invalid" && c.reference_date === today;
  const baked = await loadBakedCrossword(base, today, signal);
  if (baked) return baked;

  const current = await fetchValidated(dataUrl(base), validateCrosswordDaily, signal);
  const copies = [current];
  if (!isToday(current)) {
    copies.push(await fetchValidated(nextDataUrl(CROSSWORD_DATA_FILE, base), validateCrosswordDaily, signal));
  }
  const found = copies.find(isToday);
  if (found?.status === "ready") return found.puzzle;
  if (found) throw new CrosswordArtifactError("omitted");
  if (copies.includes("invalid")) throw new CrosswordArtifactError("invalid");
  const record = await loadRecord(base, today, signal);
  if (record === "omitted") throw new CrosswordArtifactError("unavailable");
  throw new CrosswordArtifactError(record === null ? "missing" : "invalid");
}

async function loadRecord(base: string, today: string, signal?: AbortSignal): Promise<"played" | "omitted" | null | "invalid"> {
  const validate = (value: unknown) => validateCrosswordRecord(value, today);
  const file = crosswordPublicationFile(today);
  const prefix = base.endsWith("/") ? base : `${base}/`;
  const current = await fetchValidated(`${prefix}data/${file}`, validate, signal);
  if (current !== null) return current;
  return fetchValidated(nextDataUrl(file, base), validate, signal);
}
