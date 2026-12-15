import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

export const PT_LOCALE_MARKER = "Quiz de K-pop online grátis em português";
export const EN_LOCALE_MARKER = "Daily K-pop quiz and games, free online";

const LANG_RE = /<html\b[^>]*\blang="([^"]+)"/i;
const ENTRY_URL_RE = /(?:component-url|renderer-url|before-hydration-url)="([^"]+)"|<script\b[^>]*\bsrc="([^"]+)"/g;
const IMPORT_RE = /from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s*["']([^"']+)["']/g;

function walkHtml(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const stat = statSync(full);
    if (stat.isDirectory()) walkHtml(full, out);
    else if (name.endsWith(".html")) out.push(full);
  }
  return out;
}

function resolveSpec(baseUrl, spec) {
  if (spec.startsWith("/")) return spec;
  if (!spec.startsWith(".")) return null;
  const baseDir = baseUrl.split("?")[0].replace(/\/[^/]*$/, "");
  const parts = `${baseDir}/${spec}`.split("/");
  const out = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return `/${out.join("/")}`;
}

function fileFor(dist, url) {
  const rel = url.split("?")[0].replace(/^\//, "");
  const full = join(dist, rel);
  return existsSync(full) && statSync(full).isFile() ? full : null;
}

function collectJsTree(dist, entryUrls) {
  const seen = new Set();
  const queue = [...entryUrls];
  while (queue.length > 0) {
    const url = queue.pop();
    if (seen.has(url)) continue;
    seen.add(url);
    const full = fileFor(dist, url);
    if (!full || !full.endsWith(".js")) continue;
    const text = readFileSync(full, "utf8");
    for (const match of text.matchAll(IMPORT_RE)) {
      const spec = match[1] ?? match[2] ?? match[3];
      if (!spec) continue;
      const resolved = resolveSpec(url, spec);
      if (resolved) queue.push(resolved);
    }
  }
  return [...seen];
}

export function findLocaleIsolationFailures(dist, { minPagesPerLocale = 10 } = {}) {
  const failures = [];
  if (!existsSync(dist)) return [`locale isolation: dist directory missing (${dist})`];
  const htmlFiles = walkHtml(dist).toSorted();
  let ptPages = 0;
  let enPages = 0;

  for (const file of htmlFiles) {
    const rel = relative(dist, file);
    const html = readFileSync(file, "utf8");
    const lang = html.match(LANG_RE)?.[1];
    if (lang !== "pt-BR" && lang !== "en") continue;
    const hasIsland = html.includes("<astro-island");
    const entries = [...html.matchAll(ENTRY_URL_RE)].map((m) => m[1] ?? m[2]).filter(Boolean);
    const blob = collectJsTree(dist, entries)
      .map((url) => fileFor(dist, url))
      .filter(Boolean)
      .map((p) => readFileSync(p, "utf8"))
      .join("\n");

    if (lang === "pt-BR") {
      if (blob.includes(EN_LOCALE_MARKER)) failures.push(`${rel}: PT-BR JS tree includes EN message catalog`);
      if (hasIsland) {
        ptPages += 1;
        if (!blob.includes(PT_LOCALE_MARKER)) failures.push(`${rel}: PT-BR island page missing PT-BR message catalog`);
      }
    } else {
      if (blob.includes(PT_LOCALE_MARKER)) failures.push(`${rel}: EN JS tree includes PT-BR message catalog`);
      if (hasIsland) {
        enPages += 1;
        if (!blob.includes(EN_LOCALE_MARKER)) failures.push(`${rel}: EN island page missing EN message catalog`);
      }
    }
  }

  if (ptPages < minPagesPerLocale) failures.push(`locale isolation: expected >= ${minPagesPerLocale} PT-BR island pages, saw ${ptPages}`);
  if (enPages < minPagesPerLocale) failures.push(`locale isolation: expected >= ${minPagesPerLocale} EN island pages, saw ${enPages}`);
  return failures;
}
