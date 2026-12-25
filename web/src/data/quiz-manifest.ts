import type { QuizDecadeValue } from "../components/Quiz/url-params";
import { dataUrl } from "./daily-artifact";

export class QuizArtifactError extends Error {
  constructor(public readonly kind: "missing" | "invalid") {
    super(`Quiz artifact ${kind}`);
  }
}

export type ManifestEntry = { path: string; sha256: string; session_id: string };
type ManifestSchema = "kpop-quiz-web-manifest-v2" | "kpop-quiz-web-manifest-v3";
export type Manifest = {
  schema_version: ManifestSchema;
  dataset_version: string;
  sessions: Record<string, ManifestEntry>;
};

const ENRICHED_MANIFEST = { filename: "manifest-v3.json", schema: "kpop-quiz-web-manifest-v3" } as const;
const LEGACY_MANIFEST = { filename: "manifest-v2.json", schema: "kpop-quiz-web-manifest-v2" } as const;

const HASH = /^[0-9a-f]{64}$/;

const validKey = (key: string) => /^(?:daily\.)?(?:pt-BR|en)\.(?:assisted|standard|expert)$/.test(key)
  || /^decade\.(?:1990|2000|2010|2020)\.(?:pt-BR|en)\.(?:assisted|standard|expert)$/.test(key);

function own(obj: object, key: string): unknown {
  return Object.getOwnPropertyDescriptor(obj, key)?.value;
}

function isManifestEntry(key: string, entry: unknown): entry is ManifestEntry {
  if (typeof entry !== "object" || entry === null || Array.isArray(entry)) return false;
  if (Object.keys(entry).sort().join() !== "path,session_id,sha256") return false;
  const sha256 = own(entry, "sha256");
  const path = own(entry, "path");
  const sessionId = own(entry, "session_id");
  if (typeof sha256 !== "string" || !HASH.test(sha256)) return false;
  if (path !== `session.${key}.${sha256}.json`) return false;
  return typeof sessionId === "string" && HASH.test(sessionId);
}

function isManifestSessions(value: unknown): value is Record<string, ManifestEntry> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const keys = Object.keys(value);
  if (!keys.length || !keys.every(validKey)) return false;
  return keys.every((key) => isManifestEntry(key, own(value, key)));
}

function isManifest(value: unknown, schema: ManifestSchema = LEGACY_MANIFEST.schema): value is Manifest {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  if (Object.keys(value).sort().join() !== "dataset_version,schema_version,sessions") return false;
  if (own(value, "schema_version") !== schema) return false;
  const datasetVersion = own(value, "dataset_version");
  if (typeof datasetVersion !== "string" || !HASH.test(datasetVersion)) return false;
  return isManifestSessions(own(value, "sessions"));
}

function availableDecades(manifest: Manifest): QuizDecadeValue[] {
  return ([1990, 2000, 2010, 2020] as const).filter((decade) =>
    (["pt-BR", "en"] as const).every((locale) =>
      (["assisted", "standard", "expert"] as const).every((mode) =>
        Boolean(manifest.sessions[`decade.${decade}.${locale}.${mode}`]))));
}

export function availableDecadesFromManifest(value: unknown): QuizDecadeValue[] {
  return isManifest(value) ? availableDecades(value) : [];
}

export function decadesInManifest(manifest: Manifest): QuizDecadeValue[] {
  return availableDecades(manifest);
}

export async function withQuizManifest<T>(
  baseUrl: string,
  dir: string,
  read: (manifest: Manifest) => Promise<T>,
): Promise<T> {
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
