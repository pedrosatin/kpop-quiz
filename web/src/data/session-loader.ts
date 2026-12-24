import { requireDefined } from "../lib/guards";
import { isQuizSession, type Locale, type PlayMode, type QuizSession } from "../lib/quiz-types";
import type { QuizDecadeSelection, QuizDecadeValue, QuizTheme } from "../components/Quiz/url-params";
import { dailyReferenceDate, dataUrl, noteDailyBoard, sha256Hex as sha256 } from "./daily-artifact";
import { dailyOriginPrefix, preferredDailyOrigin } from "./published-daily-dates";

export class QuizArtifactError extends Error {
  constructor(public readonly kind: "missing" | "invalid") {
    super(`Quiz artifact ${kind}`);
  }
}

type ManifestEntry = { path: string; sha256: string; session_id: string };
type ManifestSchema = "kpop-quiz-web-manifest-v2" | "kpop-quiz-web-manifest-v3";
type Manifest = {
  schema_version: ManifestSchema;
  dataset_version: string;
  sessions: Record<string, ManifestEntry>;
};

const ENRICHED_MANIFEST = { filename: "manifest-v3.json", schema: "kpop-quiz-web-manifest-v3" } as const;
const LEGACY_MANIFEST = { filename: "manifest-v2.json", schema: "kpop-quiz-web-manifest-v2" } as const;

const HASH = /^[0-9a-f]{64}$/;

const validKey = (key: string) => /^(?:daily\.)?(?:pt-BR|en)\.(?:assisted|standard|expert)$/.test(key)
  || /^decade\.(?:1990|2000|2010|2020)\.(?:pt-BR|en)\.(?:assisted|standard|expert)$/.test(key);

function isManifest(value: unknown, schema: ManifestSchema = LEGACY_MANIFEST.schema): value is Manifest {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const manifest = value as Record<string, unknown>;
  if (Object.keys(manifest).sort().join() !== "dataset_version,schema_version,sessions"
    || manifest.schema_version !== schema
    || typeof manifest.dataset_version !== "string" || !HASH.test(manifest.dataset_version)
    || typeof manifest.sessions !== "object" || manifest.sessions === null || Array.isArray(manifest.sessions)) return false;
  const sessions = manifest.sessions as Record<string, unknown>;
  if (!Object.keys(sessions).length || !Object.keys(sessions).every(validKey)) return false;
  return Object.keys(sessions).every((key) => {
    const entry = sessions[key];
    if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return false;
    const fields = entry as Record<string, unknown>;
    return Object.keys(fields).sort().join() === "path,session_id,sha256"
      && typeof fields.sha256 === "string" && HASH.test(fields.sha256)
      && fields.path === `session.${key}.${fields.sha256}.json`
      && typeof fields.session_id === "string" && HASH.test(fields.session_id);
  });
}

export interface LoadedQuizSession {
  session: QuizSession;
  availableDecades: QuizDecadeValue[];
  decades: QuizDecadeSelection;
}

function availableDecades(manifest: Manifest): QuizDecadeValue[] {
  return ([1990, 2000, 2010, 2020] as const).filter((decade) =>
    (["pt-BR", "en"] as const).every((locale) =>
      (["assisted", "standard", "expert"] as const).every((mode) =>
        Boolean(manifest.sessions[`decade.${decade}.${locale}.${mode}`]))));
}

/** Decades offered by a manifest; an invalid manifest offers none. */
export function availableDecadesFromManifest(value: unknown): QuizDecadeValue[] {
  return isManifest(value) ? availableDecades(value) : [];
}

const DECADES = [1990, 2000, 2010, 2020] as const;

async function readSession(entry: ManifestEntry, manifest: Manifest, locale: Locale, playMode: PlayMode, decade: QuizDecadeValue | null, baseUrl: string, dir = ""): Promise<QuizSession> {
  const response = await fetch(dataUrl(`${dir}${entry.path}`, baseUrl));
  if (response.status === 404) throw new QuizArtifactError("missing");
  if (!response.ok) throw new QuizArtifactError("invalid");
  let payload: unknown;
  try {
    const bytes = await response.arrayBuffer();
    if (await sha256(bytes) !== entry.sha256) throw new QuizArtifactError("invalid");
    payload = JSON.parse(new TextDecoder().decode(bytes));
  } catch (error) {
    if (error instanceof QuizArtifactError) throw error;
    throw new QuizArtifactError("invalid");
  }
  if (!isQuizSession(payload)) throw new QuizArtifactError("invalid");
  if (payload.config.language !== locale || payload.config.play_mode !== playMode
    || (decade !== null && payload.config.decade !== decade)
    || payload.dataset_version !== manifest.dataset_version
    || payload.session_id !== entry.session_id) throw new QuizArtifactError("invalid");
  return payload;
}

const DAILY_SEED = /^kpop-daily-(\d{4}-\d{2}-\d{2})$/;

function dailySessionDate(session: QuizSession): string | null {
  return DAILY_SEED.exec(session.config.seed)?.[1] ?? null;
}

async function nextDailySession(current: QuizSession, sessionKey: string, locale: Locale, playMode: PlayMode, baseUrl: string): Promise<QuizSession | null> {
  const today = dailyReferenceDate();
  const currentDate = dailySessionDate(current);
  if (currentDate === null || currentDate >= today) return null;
  try {
    return await withManifest(baseUrl, "next/", async (manifest) => {
      const entry = manifest.sessions[sessionKey];
      if (!entry) throw new QuizArtifactError("missing");
      const session = await readSession(entry, manifest, locale, playMode, null, baseUrl, "next/");
      const nextDate = dailySessionDate(session);
      return nextDate !== null && nextDate > currentDate && nextDate <= today ? session : null;
    });
  } catch {
    return null;
  }
}

async function dailyFromNextOnly(
  sessionKey: string,
  locale: Locale,
  playMode: PlayMode,
  baseUrl: string,
): Promise<QuizSession | null> {
  const today = dailyReferenceDate();
  try {
    return await withManifest(baseUrl, "next/", async (manifest) => {
      const entry = manifest.sessions[sessionKey];
      if (!entry) throw new QuizArtifactError("missing");
      const session = await readSession(entry, manifest, locale, playMode, null, baseUrl, "next/");
      const nextDate = dailySessionDate(session);
      if (nextDate === null || nextDate > today) return null;
      return noteDailyBoard(session, nextDate, today);
    });
  } catch {
    return null;
  }
}

async function withManifest<T>(baseUrl: string, dir: string, read: (manifest: Manifest) => Promise<T>): Promise<T> {
  try {
    const response = await fetch(dataUrl(`${dir}${ENRICHED_MANIFEST.filename}`, baseUrl));
    if (response.ok) {
      const manifest: unknown = await response.json();
      if (isManifest(manifest, ENRICHED_MANIFEST.schema)) return await read(manifest);
    }
  } catch {
  }
  const response = await fetch(dataUrl(`${dir}${LEGACY_MANIFEST.filename}`, baseUrl));
  if (response.status === 404) throw new QuizArtifactError("missing");
  if (!response.ok) throw new QuizArtifactError("invalid");
  let manifest: unknown;
  try {
    manifest = await response.json();
  } catch {
    throw new QuizArtifactError("invalid");
  }
  if (!isManifest(manifest, LEGACY_MANIFEST.schema)) throw new QuizArtifactError("invalid");
  return read(manifest);
}

async function combineSessions(sessions: QuizSession[], decades: QuizDecadeValue[]): Promise<QuizSession> {
  const questions = [] as QuizSession["questions"];
  const seenIds = new Set<string>();
  const seenSemanticIds = new Set<string>();
  const questionCount = Math.max(...sessions.map(({ questions: items }) => items.length));
  for (let index = 0; index < questionCount && questions.length < 10; index += 1) {
    for (const session of sessions) {
      const question = session.questions[index];
      if (!question) continue;
      if (seenIds.has(question.id) || seenSemanticIds.has(question.semantic_id)) continue;
      seenIds.add(question.id);
      seenSemanticIds.add(question.semantic_id);
      questions.push(question);
      if (questions.length === 10) break;
    }
  }
  if (questions.length !== 10) throw new QuizArtifactError("invalid");
  const first = requireDefined(sessions[0], "Missing first quiz session");
  const identity = JSON.stringify({
    dataset_version: first.dataset_version,
    decades,
    source_sessions: sessions.map(({ session_id }) => session_id),
    question_ids: questions.map(({ id }) => id),
  });
  const id = await sha256(new TextEncoder().encode(identity).buffer);
  return {
    ...first,
    session_id: id,
    config: { ...first.config, decade: null, seed: id },
    questions,
  };
}

async function dailyFromPreferredOrigin(options: {
  sessionKey: string;
  locale: Locale;
  playMode: PlayMode;
  baseUrl: string;
  origin: "main" | "next";
}): Promise<LoadedQuizSession | null> {
  const today = dailyReferenceDate();
  const dir = dailyOriginPrefix(options.origin);
  try {
    return await withManifest(options.baseUrl, dir, async (manifest) => {
      const entry = manifest.sessions[options.sessionKey];
      if (!entry) return null;
      const session = await readSession(entry, manifest, options.locale, options.playMode, null, options.baseUrl, dir);
      const date = dailySessionDate(session);
      if (date !== today) return null;
      return {
        session: noteDailyBoard(session, date, today),
        availableDecades: options.origin === "main" ? availableDecades(manifest) : [],
        decades: [],
      };
    });
  } catch {
    return null;
  }
}

export async function loadQuizSessionWithAvailability(
  locale: Locale,
  playMode: PlayMode,
  theme: QuizTheme = "history", baseUrl?: string, decades: readonly QuizDecadeValue[] = [],
): Promise<LoadedQuizSession> {
  const effectiveBaseUrl = baseUrl ?? import.meta.env.BASE_URL;
  if (theme === "daily" && decades.length === 0) {
    const origin = preferredDailyOrigin(dailyReferenceDate());
    if (origin) {
      const direct = await dailyFromPreferredOrigin({
        sessionKey: `daily.${locale}.${playMode}`,
        locale,
        playMode,
        baseUrl: effectiveBaseUrl,
        origin,
      });
      if (direct) return direct;
    }
  }
  try {
    return await withManifest(effectiveBaseUrl, "", (manifest) =>
      loadFromManifest(manifest, locale, playMode, theme, effectiveBaseUrl, decades));
  } catch (error) {
    if (theme === "daily" && error instanceof QuizArtifactError && error.kind === "missing") {
      const fromNext = await dailyFromNextOnly(`daily.${locale}.${playMode}`, locale, playMode, effectiveBaseUrl);
      if (fromNext) return { session: fromNext, availableDecades: [], decades: [] };
    }
    throw error;
  }
}

async function loadFromManifest(
  manifest: Manifest, locale: Locale, playMode: PlayMode, theme: QuizTheme, effectiveBaseUrl: string,
  decades: readonly QuizDecadeValue[],
): Promise<LoadedQuizSession> {
  const selected = [...new Set(decades)].filter((decade) => DECADES.includes(decade)).sort((a, b) => a - b);
  const available = availableDecades(manifest);
  if (selected.length) {
    const resolved = selected.filter((decade) => Boolean(manifest.sessions[`decade.${decade}.${locale}.${playMode}`]));
    if (resolved.length) {
      const sessions = await Promise.all(resolved.map((decade) => readSession(
        requireDefined(manifest.sessions[`decade.${decade}.${locale}.${playMode}`], "Missing selected quiz session"),
        manifest, locale, playMode, decade, effectiveBaseUrl,
      )));
      const session = sessions.length === 1
        ? requireDefined(sessions[0], "Missing quiz session")
        : await combineSessions(sessions, resolved);
      return { session, availableDecades: available, decades: resolved };
    }
  }
  const sessionKey = theme === "daily" ? `daily.${locale}.${playMode}` : `${locale}.${playMode}`;
  const entry = manifest.sessions[sessionKey];
  if (!entry) {
    if (theme === "daily") {
      const fromNext = await dailyFromNextOnly(sessionKey, locale, playMode, effectiveBaseUrl);
      if (fromNext) return { session: fromNext, availableDecades: available, decades: [] };
    }
    throw new QuizArtifactError("missing");
  }
  let session: QuizSession;
  try {
    session = await readSession(entry, manifest, locale, playMode, null, effectiveBaseUrl);
  } catch (error) {
    if (theme === "daily" && error instanceof QuizArtifactError && error.kind === "missing") {
      const fromNext = await dailyFromNextOnly(sessionKey, locale, playMode, effectiveBaseUrl);
      if (fromNext) return { session: fromNext, availableDecades: available, decades: [] };
    }
    throw error;
  }
  if (theme !== "daily") return { session, availableDecades: available, decades: [] };
  const daily = await nextDailySession(session, sessionKey, locale, playMode, effectiveBaseUrl) ?? session;
  return { session: noteDailyBoard(daily, dailySessionDate(daily)), availableDecades: available, decades: [] };
}

export async function loadQuizSession(
  locale: Locale,
  playMode: PlayMode,
  theme: QuizTheme = "history", baseUrl?: string, decades: readonly QuizDecadeValue[] = [],
): Promise<QuizSession> {
  const loaded = await loadQuizSessionWithAvailability(locale, playMode, theme, baseUrl, decades);
  return loaded.session;
}
