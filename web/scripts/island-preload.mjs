import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const STATIC_IMPORT = /(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+\.js)["']/g;
const ISLAND = /<astro-island\b[^>]*>/g;
const ISLAND_URL = /(?:component-url|renderer-url)="([^"]+)"/g;

/**
 * Add a modulepreload link for every module the `client:load` islands of a
 * page import statically. Without it the browser finds one level of the graph
 * per round trip.
 *
 * @param {string} html
 * @param {(url: string) => string | null} readModule source of a module URL, or null
 */
export function withIslandPreloads(html, readModule) {
  const found = new Set();
  const visit = (url) => {
    if (found.has(url)) return;
    const code = readModule(url);
    if (code === null) return;
    found.add(url);
    for (const [, path] of code.matchAll(STATIC_IMPORT)) visit(posix.join(posix.dirname(url), path));
  };
  for (const [tag] of html.matchAll(ISLAND)) {
    if (!tag.includes(' client="load"')) continue;
    for (const [, url] of tag.matchAll(ISLAND_URL)) visit(url);
  }
  const links = [...found].map((url) => `<link rel="modulepreload" href="${url}">`).join("");
  return links ? html.replace("</head>", () => `${links}</head>`) : html;
}

export function islandModulePreload() {
  let base = "/";
  return {
    name: "kpop-quiz:island-modulepreload",
    hooks: {
      /** @param {{ config: { base: string } }} options */
      "astro:config:done": ({ config }) => {
        base = `${config.base.replace(/\/$/, "")}/`;
      },
      /** @param {{ dir: URL }} options */
      "astro:build:done": ({ dir }) => {
        const dist = fileURLToPath(dir);
        const readModule = (url) => {
          const file = join(dist, url.slice(base.length));
          return url.startsWith(base) && existsSync(file) ? readFileSync(file, "utf8") : null;
        };
        for (const name of readdirSync(dist, { recursive: true })) {
          if (!String(name).endsWith(".html")) continue;
          const file = join(dist, String(name));
          writeFileSync(file, withIslandPreloads(readFileSync(file, "utf8"), readModule));
        }
      },
    },
  };
}
