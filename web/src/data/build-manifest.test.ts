import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import publishedManifest from "../tests/fixtures/manifest-v2.json";
import { initialQuizDecades } from "./build-manifest";
import { availableDecadesFromManifest } from "./session-loader";

const decadeSessions = Object.entries(publishedManifest.sessions)
  .filter(([key]) => key.startsWith("daily."))
  .map(([key, entry]) => {
    const decadeKey = key.replace("daily.", "decade.2000.");
    return [decadeKey, { ...entry, path: `session.${decadeKey}.${entry.sha256}.json` }];
  });

describe("build-time quiz decades", () => {
  const file = path.resolve(process.cwd(), "public/data/manifest-v2.json");

  it("reads a subset of the known decades from the published manifest", () => {
    const manifest = { ...publishedManifest, sessions: Object.fromEntries(decadeSessions) };
    using read = vi.spyOn(fs, "readFileSync").mockReturnValueOnce(JSON.stringify(manifest));
    expect(initialQuizDecades()).toEqual([2000]);
    expect(read).toHaveBeenCalledWith(file, "utf-8");
  });

  it("offers no decades when the published manifest is absent", () => {
    using read = vi.spyOn(fs, "readFileSync").mockImplementationOnce(() => {
      throw Object.assign(new Error("manifest missing"), { code: "ENOENT" });
    });
    expect(initialQuizDecades()).toEqual([]);
    expect(read).toHaveBeenCalledWith(file, "utf-8");
  });

  it("returns no decades for a value that is not a manifest", () => {
    expect(availableDecadesFromManifest({ sessions: "none" })).toEqual([]);
    expect(availableDecadesFromManifest(null)).toEqual([]);
    expect(availableDecadesFromManifest("manifest")).toEqual([]);
  });
});
