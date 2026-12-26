import { defineConfig } from "astro/config";
import preact from "@astrojs/preact";
import { stagingCsp } from "./scripts/csp-policy.mjs";
import { islandModulePreload } from "./scripts/island-preload.mjs";

const site = process.env.ASTRO_SITE || "https://kpopquiz.online";
const base = process.env.ASTRO_BASE || undefined;

export default defineConfig({
  site,
  base,
  output: "static",
  build: { inlineStylesheets: "always" },
  prefetch: {
    prefetchAll: false,
    defaultStrategy: "hover",
  },
  integrations: [preact(), islandModulePreload(), stagingCsp()],
});
