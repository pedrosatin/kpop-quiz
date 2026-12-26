import { describe, expect, it } from "vitest";

import { withIslandPreloads } from "../../scripts/island-preload.mjs";

const modules: Record<string, string> = {
  "/base/_astro/Game.js": 'import{a}from"./shared.js";import"./side.js";const lazy=()=>import("./lazy.js");',
  "/base/_astro/shared.js": 'export{a}from"./deep.js";',
  "/base/_astro/side.js": "",
  "/base/_astro/deep.js": "",
  "/base/_astro/lazy.js": "",
  "/base/_astro/client.js": "",
  "/base/_astro/Menu.js": "",
};

const island = (component: string, directive: string) =>
  `<astro-island component-url="/base/_astro/${component}.js" renderer-url="/base/_astro/client.js" client="${directive}">`;

describe("withIslandPreloads", () => {
  it("preloads the static graph of client:load islands and nothing else", () => {
    const html = `<head></head><body>${island("Game", "load")}${island("Menu", "idle")}`;
    const result = withIslandPreloads(html, (url) => modules[url] ?? null);
    const preloaded = [...result.matchAll(/rel="modulepreload" href="\/base\/_astro\/(\w+)\.js"/g)].map(([, name = ""]) => name);
    expect(preloaded.toSorted((a, b) => a.localeCompare(b))).toEqual(["client", "deep", "Game", "shared", "side"]);
    expect(result.indexOf("modulepreload")).toBeLessThan(result.indexOf("</head>"));
  });

  it("leaves a page without eager islands untouched", () => {
    const html = `<head></head><body>${island("Menu", "idle")}`;
    expect(withIslandPreloads(html, (url) => modules[url] ?? null)).toBe(html);
  });
});
