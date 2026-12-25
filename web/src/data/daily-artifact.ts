const DAILY_TIME_ZONE = "America/Sao_Paulo";

export async function tryPreferredDailyLoad<T>(
  load: () => Promise<T | null>,
  signal?: AbortSignal,
): Promise<T | null> {
  try {
    return await load();
  } catch (error) {
    if (signal?.aborted) throw error;
    return null;
  }
}

const publishedDailyDatesModule = import("./published-daily-dates");
publishedDailyDatesModule.catch(() => undefined);

export async function preferredDailyDates() {
  return publishedDailyDatesModule;
}

export function dailyReferenceDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DAILY_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/**
 * Seconds until the next daily challenge, the next midnight in Sao Paulo:
 * 86400 right at midnight, 1 at 23:59:59. Brazil has kept UTC-3 all year
 * since 2019, so every day has 24 hours.
 */
export function secondsUntilNextDaily(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: DAILY_TIME_ZONE,
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(now);
  const field = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return 86400 - (field("hour") * 3600 + field("minute") * 60 + field("second"));
}

export function dataUrl(filename: string, baseUrl: string): string {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return `${base}data/${filename}`;
}

export function nextDataUrl(filename: string, baseUrl: string): string {
  return dataUrl(`next/${filename}`, baseUrl);
}

export async function sha256Hex(bytes: BufferSource): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function canonicalJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalJson);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, nested]) => [key, canonicalJson(nested)]),
    );
  }
  return value;
}

const staleBoards = new WeakMap<object, string>();

/**
 * Notes, when a loader serves `board`, whether its day is before `today`.
 * The single place that decides whether a daily board is today's.
 */
export function noteDailyBoard<T extends object>(
  board: T,
  referenceDate: string | null | undefined,
  today: string = dailyReferenceDate(),
): T {
  if (referenceDate && referenceDate < today) staleBoards.set(board, referenceDate);
  return board;
}

/**
 * The date of a board a loader served after its day; undefined for today's
 * board and for one that never went through a loader. Such a board is not
 * today's challenge: the game shows its date and counts no daily match.
 */
export function staleDailyDate(board: object | null | undefined): string | undefined {
  return board ? staleBoards.get(board) : undefined;
}

/** True when the host has no JSON for this URL (404 or an HTML fallback page). */
export function isMissingDailyResponse(response: Response): boolean {
  const contentType = response.headers?.get?.("content-type");
  return response.status === 404
    || (response.ok && !!contentType?.startsWith("text/html"));
}

/**
 * When the main daily file is absent, try data/next/. Accepts a board whose
 * reference_date is today or earlier (noted stale when earlier). A future
 * board, a failed fetch, or an invalid payload yields null so the loader can
 * keep reporting missing.
 */
export async function loadNextDailyWhenMissing<T extends { reference_date: string }>(
  filename: string,
  baseUrl: string,
  isValid: (value: unknown) => value is T,
  today: string = dailyReferenceDate(),
): Promise<T | null> {
  try {
    const response = await fetch(nextDataUrl(filename, baseUrl));
    if (isMissingDailyResponse(response) || !response.ok) return null;
    const payload: unknown = await response.json();
    if (isValid(payload) && payload.reference_date <= today) {
      return noteDailyBoard(payload, payload.reference_date, today);
    }
  } catch {
  }
  return null;
}

/**
 * Newer of the main artifact and its next/ copy, never past today, noted as
 * stale when neither is today's. Any failure to load or validate the next/
 * copy keeps the main artifact.
 */
export async function preferNextDaily<T extends { reference_date: string }>(
  current: T,
  filename: string,
  baseUrl: string,
  isValid: (value: unknown) => value is T,
  today: string = dailyReferenceDate(),
): Promise<T> {
  const board = await newerDaily(current, filename, baseUrl, isValid, today);
  return noteDailyBoard(board, board.reference_date, today);
}

async function newerDaily<T extends { reference_date: string }>(
  current: T,
  filename: string,
  baseUrl: string,
  isValid: (value: unknown) => value is T,
  today: string,
): Promise<T> {
  if (current.reference_date >= today) return current;
  try {
    const response = await fetch(nextDataUrl(filename, baseUrl));
    if (!response.ok) return current;
    const payload: unknown = await response.json();
    if (
      isValid(payload)
      && payload.reference_date > current.reference_date
      && payload.reference_date <= today
    ) {
      return payload;
    }
  } catch {
  }
  return current;
}

async function readDailyJson<T extends { reference_date: string }>(
  url: string,
  guard: (value: unknown) => value is T,
  ErrorType: new (kind: "missing" | "invalid") => Error,
): Promise<T | "missing"> {
  let response: Response;
  try {
    response = await fetch(url);
  } catch {
    throw new ErrorType("invalid");
  }
  if (isMissingDailyResponse(response)) return "missing";
  if (!response.ok) throw new ErrorType("invalid");
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ErrorType("invalid");
  }
  if (!guard(payload)) throw new ErrorType("invalid");
  return payload;
}

async function loadBakedDailyBoard<T extends { reference_date: string }>(options: {
  filename: string;
  guard: (value: unknown) => value is T;
  ErrorType: new (kind: "missing" | "invalid") => Error;
  baseUrl: string;
  today: string;
  cacheBust?: boolean;
}): Promise<T | null> {
  return tryPreferredDailyLoad(async () => {
    const { preferredDailyPath } = await preferredDailyDates();
    const relative = preferredDailyPath(options.filename, options.today);
    if (!relative) return null;
    const baseTarget = dataUrl(relative, options.baseUrl);
    const targetUrl = options.cacheBust && !relative.startsWith("next/")
      ? `${baseTarget}?d=${options.today}`
      : baseTarget;
    const direct = await readDailyJson(targetUrl, options.guard, options.ErrorType);
    if (direct === "missing" || direct.reference_date !== options.today) return null;
    return noteDailyBoard(direct, direct.reference_date, options.today);
  });
}

export async function loadDailyBoard<T extends { reference_date: string }>(options: {
  filename: string;
  guard: (value: unknown) => value is T;
  ErrorType: new (kind: "missing" | "invalid") => Error;
  baseUrl?: string | undefined;
  today?: string;
  cacheBust?: boolean;
}): Promise<T> {
  const effectiveBaseUrl = options.baseUrl ?? import.meta.env.BASE_URL;
  const today = options.today ?? dailyReferenceDate();
  const baked = await loadBakedDailyBoard({
    filename: options.filename,
    guard: options.guard,
    ErrorType: options.ErrorType,
    baseUrl: effectiveBaseUrl,
    today,
    ...(options.cacheBust === undefined ? {} : { cacheBust: options.cacheBust }),
  });
  if (baked) return baked;

  const baseTarget = dataUrl(options.filename, effectiveBaseUrl);
  const targetUrl = options.cacheBust ? `${baseTarget}?d=${today}` : baseTarget;

  let response: Response;
  try {
    response = await fetch(targetUrl);
  } catch {
    throw new options.ErrorType("invalid");
  }

  if (isMissingDailyResponse(response)) {
    const fromNext = await loadNextDailyWhenMissing(options.filename, effectiveBaseUrl, options.guard, today);
    if (fromNext) return fromNext;
    throw new options.ErrorType("missing");
  }
  if (!response.ok) throw new options.ErrorType("invalid");

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new options.ErrorType("invalid");
  }

  if (!options.guard(payload)) throw new options.ErrorType("invalid");
  return preferNextDaily(payload, options.filename, effectiveBaseUrl, options.guard, today);
}
