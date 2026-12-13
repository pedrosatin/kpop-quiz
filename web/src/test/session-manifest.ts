import manifest from "../tests/fixtures/manifest-v2.json";

type FixtureEntry = (typeof manifest.sessions)["pt-BR.standard"];

export function cloneSessionManifest() {
  const sessions: typeof manifest.sessions & Record<string, FixtureEntry> = structuredClone(manifest.sessions);
  return { ...manifest, sessions };
}
