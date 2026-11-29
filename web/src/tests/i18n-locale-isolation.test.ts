import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { messages as messagesEn } from "../i18n/messages-en";
import { messages as messagesPtBr } from "../i18n/messages-pt-BR";
import {
  EN_LOCALE_MARKER,
  findLocaleIsolationFailures,
  PT_LOCALE_MARKER,
} from "../../scripts/locale-isolation.mjs";

const tempDirs: string[] = [];

function makeFixtureDist(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "locale-iso-"));
  tempDirs.push(dir);
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, content, "utf8");
  }
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

describe("i18n locale isolation", () => {
  it("keeps the PT and EN markers exclusive to their own catalogs", () => {
    const ptJson = JSON.stringify(messagesPtBr);
    const enJson = JSON.stringify(messagesEn);
    expect(ptJson).toContain(PT_LOCALE_MARKER);
    expect(ptJson).not.toContain(EN_LOCALE_MARKER);
    expect(enJson).toContain(EN_LOCALE_MARKER);
    expect(enJson).not.toContain(PT_LOCALE_MARKER);
  });

  it("fails when dist is missing", () => {
    const failures = findLocaleIsolationFailures("/nonexistent/dist/path");
    expect(failures.length).toBeGreaterThan(0);
  });

  it("passes on isolated PT/EN HTML trees and flags cross-locale leaks or missing locale chunks", () => {
    const clean = makeFixtureDist({
      "pt-br/index.html": `<html lang="pt-BR"><astro-island component-url="/_astro/pt.js"></astro-island></html>`,
      "en/index.html": `<html lang="en"><astro-island component-url="/_astro/en.js"></astro-island></html>`,
      "_astro/pt.js": `import "./msg-pt.js";`,
      "_astro/msg-pt.js": `export const m = "${PT_LOCALE_MARKER}";`,
      "_astro/en.js": `import "./msg-en.js";`,
      "_astro/msg-en.js": `export const m = "${EN_LOCALE_MARKER}";`,
    });
    expect(findLocaleIsolationFailures(clean, { minPagesPerLocale: 1 })).toEqual([]);

    const leaked = makeFixtureDist({
      "pt-br/index.html": `<html lang="pt-BR"><astro-island component-url="/_astro/pt.js"></astro-island></html>`,
      "en/index.html": `<html lang="en"><astro-island component-url="/_astro/en.js"></astro-island></html>`,
      "_astro/pt.js": `import "./msg-pt.js"; import "./msg-en.js";`,
      "_astro/msg-pt.js": `export const m = "${PT_LOCALE_MARKER}";`,
      "_astro/en.js": `export const x = 1;`,
      "_astro/msg-en.js": `export const m = "${EN_LOCALE_MARKER}";`,
    });
    const issues = findLocaleIsolationFailures(leaked, { minPagesPerLocale: 1 });
    expect(issues.some((m) => m.includes("PT-BR JS tree includes EN"))).toBe(true);
    expect(issues.some((m) => m.includes("EN island page missing EN"))).toBe(true);
  });
});
