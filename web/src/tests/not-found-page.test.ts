import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SEO_ROUTES } from "../lib/seo-routes";

const PAGE = join(import.meta.dirname, "../pages/404.astro");

const EXPECTED_PATHS = [
  "/pt-br/",
  "/pt-br/grid/",
  "/pt-br/conexoes/",
  "/pt-br/adivinhe/",
  "/pt-br/caca-palavras/",
  "/pt-br/mapa/",
  "/pt-br/linha-do-tempo/",
  "/pt-br/codigo/",
  "/pt-br/cruzadinha/",
  "/pt-br/palavras-conectadas/",
  "/en/",
  "/en/grid/",
  "/en/connections/",
  "/en/guess/",
  "/en/word-search/",
  "/en/map/",
  "/en/timeline/",
  "/en/code/",
  "/en/crossword/",
  "/en/strands/",
] as const;

describe("404 page", () => {
  it("stays out of the index and links to every game in both languages", () => {
    const source = readFileSync(PAGE, "utf8");
    expect(source).toContain("indexable={false}");
    expect(source).not.toContain("canonicalPath");
    expect(source).toContain('id="not-found"');
    expect(source).toContain('tabindex="-1"');
    expect(source).toContain("SEO_ROUTES");
    expect(source).toContain("seoGameName");
    const routePaths = new Set(SEO_ROUTES.map((route) => route.path));
    for (const path of EXPECTED_PATHS) {
      expect(routePaths.has(path), `missing SEO route ${path}`).toBe(true);
    }
  });
});
