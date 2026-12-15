import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

type Rule = { pattern: RegExp; headers: [string, string][] };

const rules: Rule[] = [];
for (const line of readFileSync(join(import.meta.dirname, "../../public/_headers"), "utf8").split("\n")) {
  if (!line.trim() || line.trim().startsWith("#")) continue;
  if (!/^\s/.test(line)) {
    const source = line.trim().replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/:\w+/g, "[^/]+");
    rules.push({ pattern: new RegExp(`^${source}$`), headers: [] });
    continue;
  }
  const [name, ...value] = line.trim().split(":");
  rules.at(-1)!.headers.push([name!.toLowerCase(), value.join(":").trim()]);
}

const cacheControl = (path: string) =>
  rules.filter((rule) => rule.pattern.test(path)).flatMap((rule) => rule.headers.filter(([name]) => name === "cache-control").map(([, value]) => value));

describe("_headers Cache-Control (Pages joins a repeated header from every matching rule)", () => {
  it("caches the content-hashed /_astro/ files for a year as immutable, with a single value", () => {
    expect(cacheControl("/_astro/StatsNavTrigger.dmPAuoJv.js")).toEqual(["public, max-age=31536000, immutable"]);
    expect(cacheControl("/_astro/fonts/noto-sans.Ab12Cd34.woff2")).toEqual(["public, max-age=31536000, immutable"]);
  });

  it("caches self-hosted /fonts/*.woff2 for a year as immutable, with a single value", () => {
    expect(cacheControl("/fonts/dm-sans/DMSans-latin-wght.woff2")).toEqual(["public, max-age=31536000, immutable"]);
    expect(cacheControl("/fonts/bricolage-grotesque/BricolageGrotesque-latin-wght.woff2")).toEqual([
      "public, max-age=31536000, immutable",
    ]);
  });

  it.each(["/", "/pt-br/", "/en/connections/", "/data/connections.daily.json", "/data/next/name-guess.daily.json", "/favicon.svg", "/fonts/dm-sans/README.md"])(
    "leaves %s on the Pages default, max-age=0 with must-revalidate, so the daily puzzle shows up (ADR 025)",
    (path) => {
      expect(cacheControl(path)).toEqual([]);
    },
  );
});
