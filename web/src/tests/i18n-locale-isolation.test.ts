import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../..");
const DIST = join(ROOT, "dist");

const PT_MARKER = "Quiz de K-pop online grátis em português";
const EN_MARKER = "Free online K-pop quiz and daily games";

const ROUTES: Array<{ path: string; locale: "pt-BR" | "en" }> = [
  { path: "pt-br/index.html", locale: "pt-BR" },
  { path: "en/index.html", locale: "en" },
  { path: "pt-br/conexoes/index.html", locale: "pt-BR" },
  { path: "en/connections/index.html", locale: "en" },
  { path: "pt-br/grid/index.html", locale: "pt-BR" },
  { path: "en/grid/index.html", locale: "en" },
];

const islandUrlRe = /(?:component-url|renderer-url)="([^"]+)"/g;
const importRe =
  /from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s*["']([^"']+)["']/g;

function resolveSpec(baseUrl: string, spec: string): string | null {
  if (spec.startsWith("/")) return spec;
  if (!spec.startsWith(".")) return null;
  const baseDir = baseUrl.split("?")[0]!.replace(/\/[^/]*$/, "");
  const parts = `${baseDir}/${spec}`.split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return `/${out.join("/")}`;
}

function fileFor(url: string): string | null {
  const rel = url.split("?")[0]!.replace(/^\//, "");
  const path = join(DIST, rel);
  return existsSync(path) ? path : null;
}

function collectJsTree(entryUrls: string[]): string[] {
  const seen = new Set<string>();
  const queue = [...entryUrls];
  while (queue.length > 0) {
    const url = queue.pop()!;
    if (seen.has(url)) continue;
    seen.add(url);
    const path = fileFor(url);
    if (!path || !path.endsWith(".js")) continue;
    const text = readFileSync(path, "utf8");
    for (const match of text.matchAll(importRe)) {
      const spec = match[1] ?? match[2] ?? match[3];
      if (!spec) continue;
      const resolved = resolveSpec(url, spec);
      if (resolved) queue.push(resolved);
    }
  }
  return [...seen];
}

function routeJsTexts(relHtml: string): string[] {
  const html = readFileSync(join(DIST, relHtml), "utf8");
  const entries = [...html.matchAll(islandUrlRe)].map((match) => match[1]!);
  return collectJsTree(entries)
    .map(fileFor)
    .filter((path): path is string => path !== null)
    .map((path) => readFileSync(path, "utf8"));
}

describe("i18n locale isolation in dist", () => {
  it.skipIf(!existsSync(join(DIST, "pt-br/conexoes/index.html")))(
    "keeps PT routes free of the EN message catalog and EN routes free of PT",
    () => {
      for (const route of ROUTES) {
        const texts = routeJsTexts(route.path);
        const blob = texts.join("\n");
        if (route.locale === "pt-BR") {
          expect(blob, route.path).toContain(PT_MARKER);
          expect(blob, route.path).not.toContain(EN_MARKER);
        } else {
          expect(blob, route.path).toContain(EN_MARKER);
          expect(blob, route.path).not.toContain(PT_MARKER);
        }
      }
    },
  );
});
