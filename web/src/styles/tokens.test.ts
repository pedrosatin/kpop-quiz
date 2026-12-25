import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function toLinear(c: number): number {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const rs = toLinear(r);
  const gs = toLinear(g);
  const bs = toLinear(b);
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hexToRgb(hex1));
  const l2 = relativeLuminance(hexToRgb(hex2));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const tokensCss = fs.readFileSync(path.resolve(__dirname, "tokens.css"), "utf-8");

/** Reads `--name: light-dark(#a, #b)` or `--name: #a` from tokens.css. */
function token(name: string, theme: "light" | "dark"): string {
  const match = tokensCss.match(new RegExp(`--${name}:\\s*([^;]+);`));
  if (!match) throw new Error(`Token --${name} not found`);
  const value = match[1]!.trim();
  const pair = value.match(/^light-dark\((#[0-9A-Fa-f]{6}),\s*(#[0-9A-Fa-f]{6})\)$/);
  if (pair) return theme === "light" ? pair[1]! : pair[2]!;
  if (/^#[0-9A-Fa-f]{6}$/.test(value)) return value;
  throw new Error(`Token --${name} is not a literal color: ${value}`);
}

const GAME_COLORS = [
  "quiz",
  "grid",
  "connections",
  "name-guess",
  "word-search",
  "map",
  "timeline",
  "strands",
  "crossword",
  "code",
];

const TEXT_PAIRS: Array<[string, string]> = [
  ["color-text", "color-canvas"],
  ["color-text", "color-surface"],
  ["color-text", "color-surface-muted"],
  ["color-text-muted", "color-canvas"],
  ["color-text-muted", "color-surface"],
  ["color-text-muted", "color-surface-muted"],
  ["color-action-text", "color-action"],
  ["color-action-text", "color-action-hover"],
  ["color-link", "color-canvas"],
  ["color-link", "color-surface"],
  // Source links inside the answered quiz bar
  ["color-link", "color-success-bg"],
  ["color-link", "color-error-bg"],
  ["color-success-text", "color-success-bg"],
  ["color-error-text", "color-error-bg"],
  ["color-warning-text", "color-warning-bg"],
  ["color-text", "color-success-bg"],
  ["color-text", "color-error-bg"],
  ["color-text-muted", "color-success-bg"],
  ["color-text-muted", "color-error-bg"],
  ["color-success-text", "color-surface"],
  ["color-error-text", "color-surface"],
  ["color-link", "color-surface-muted"],
  ["color-hit-text", "color-hit"],
  ["color-near-text", "color-near"],
  ["color-miss-text", "color-miss"],
  ["color-hit-hc-text", "color-hit-hc"],
  ["color-near-hc-text", "color-near-hc"],
  ["color-level-1-text", "color-level-1"],
  ["color-level-2-text", "color-level-2"],
  ["color-level-3-text", "color-level-3"],
  ["color-level-4-text", "color-level-4"],
  ...[0, 1, 2, 3, 4, 5].map((i): [string, string] => [`color-found-${i}-text`, `color-found-${i}`]),
  ...GAME_COLORS.map((game): [string, string] => ["color-game-ink", `color-game-${game}`]),
];

const UI_PAIRS: Array<[string, string]> = [
  ["color-border", "color-surface"],
  ["color-border", "color-canvas"],
  ["color-focus", "color-surface"],
  ["color-focus", "color-canvas"],
];

describe("Design Tokens - WCAG 2.2 AA Contrast Ratios", () => {
  for (const theme of ["light", "dark"] as const) {
    describe(`${theme} theme`, () => {
      it.each(TEXT_PAIRS)("%s on %s meets 4.5:1", (fg, bg) => {
        expect(contrastRatio(token(fg, theme), token(bg, theme))).toBeGreaterThanOrEqual(4.5);
      });

      it.each(UI_PAIRS)("%s against %s meets 3:1", (fg, bg) => {
        expect(contrastRatio(token(fg, theme), token(bg, theme))).toBeGreaterThanOrEqual(3.0);
      });
    });
  }

  it("keeps the Photocard palette documented in DESIGN.md", () => {
    const palette: Record<string, [string, string]> = {
      "color-canvas": ["#FDF4F6", "#18111A"],
      "color-surface": ["#FFFFFF", "#241A27"],
      "color-surface-muted": ["#F6E6EC", "#33263A"],
      "color-text": ["#2B1622", "#FFF4F8"],
      "color-text-muted": ["#6A525E", "#CDBAC6"],
      "color-border": ["#8F7480", "#8F7A90"],
      "color-action": ["#C0185C", "#FF7FAE"],
      "color-action-hover": ["#9A1049", "#FFA6C7"],
      "color-action-text": ["#FFFFFF", "#2B0B1A"],
      "color-link": ["#7A2390", "#E3B5F5"],
      "color-focus": ["#0067CC", "#7CC4FF"],
    };
    for (const [name, [light, dark]] of Object.entries(palette)) {
      expect([name, token(name, "light"), token(name, "dark")]).toEqual([name, light, dark]);
    }
  });

  it("gives every game its own color, covered in forced-colors mode", () => {
    const forced = tokensCss.slice(tokensCss.indexOf("@media (forced-colors: active)"));
    for (const game of GAME_COLORS) {
      expect(token(`color-game-${game}`, "light")).toMatch(/^#[0-9A-F]{6}$/);
      expect(forced).toContain(`--color-game-${game}: Canvas;`);
    }
    expect(forced).toContain("--color-game-ink: CanvasText;");
  });
});

describe("Local Font Assets and CSS Declarations", () => {
  const cssPath = path.resolve(__dirname, "global.css");
  const fontsDir = path.resolve(__dirname, "../../public/fonts");

  it("contains valid global.css with no external Google Fonts imports", () => {
    const css = fs.readFileSync(path.resolve(__dirname, "base.css"), "utf-8");
    expect(css).not.toContain("fonts.googleapis.com");
    expect(css).not.toContain("fonts.gstatic.com");
    expect(css).toContain('@font-face');
    expect(css).toContain('"Bricolage Grotesque"');
    expect(css).toContain('"DM Sans"');
    expect(css).not.toMatch(/Space Grotesk|Noto Sans/);
    expect(css).toContain("font-display: swap");
  });

  it("keeps @font-face unicode-range aligned with subset-fonts.sh", () => {
    const css = fs.readFileSync(path.resolve(__dirname, "base.css"), "utf-8");
    const subset = fs.readFileSync(path.resolve(__dirname, "../../scripts/subset-fonts.sh"), "utf-8");
    const subsetMatch = subset.match(/unicodes="([^"]+)"/);
    expect(subsetMatch).not.toBeNull();
    const subsetRange = subsetMatch![1]!.split(",").map((part) => part.trim()).join(", ");
    const faces = [...css.matchAll(/font-family:\s*"(Bricolage Grotesque|DM Sans)";[\s\S]*?unicode-range:\s*([^;]+);/g)];
    expect(faces.map((match) => match[1]!).sort((a, b) => a.localeCompare(b))).toEqual(["Bricolage Grotesque", "DM Sans"]);
    for (const match of faces) {
      expect(match[2]!.trim()).toBe(subsetRange);
    }
  });

  it("declares required design token variables in tokens.css", () => {
    const css = tokensCss;
    const requiredTokens = [
      "--color-canvas",
      "--color-surface",
      "--color-surface-muted",
      "--color-text",
      "--color-text-muted",
      "--color-border",
      "--color-action",
      "--color-action-hover",
      "--color-link",
      "--color-focus",
      "--color-success-text",
      "--color-success-bg",
      "--color-error-text",
      "--color-error-bg",
      "--color-theme",
      "--space-1",
      "--space-8",
      "--radius-control",
      "--radius-card",
      "--radius-pill",
      "--shadow-card",
      "--shadow-focus",
      "--font-title",
      "--font-body",
    ];
    for (const token of requiredTokens) {
      expect(css).toContain(token);
    }
  });

  it("supports light, dark, system, forced-colors, and reduced motion", () => {
    const base = fs.readFileSync(path.resolve(__dirname, "base.css"), "utf-8");
    // System preference by default, overridable by the theme selector.
    expect(tokensCss).toContain("color-scheme: light dark;");
    expect(tokensCss).toMatch(/:root\[data-theme="light"\]\s*\{\s*color-scheme: light;/);
    expect(tokensCss).toMatch(/:root\[data-theme="dark"\]\s*\{\s*color-scheme: dark;/);
    expect(tokensCss).toContain("@media (forced-colors: active)");
    expect(base).toContain("@media (prefers-reduced-motion: reduce)");
  });

  it("exposes feel-feedback motion tokens", () => {
    expect(tokensCss).toContain("--ease-out:");
    expect(tokensCss).toContain("--duration-feedback:");
    expect(tokensCss).toContain("--duration-feedback-result:");
  });

  it("exposes skeleton delay and sheen tokens", () => {
    expect(tokensCss).toContain("--color-skeleton:");
    expect(tokensCss).toContain("--color-skeleton-sheen:");
    expect(tokensCss).toContain("--delay-skeleton:");
    expect(tokensCss).toContain("--duration-skeleton-sweep:");
  });

  it("imports only shared stylesheets from the global entry point", () => {
    const css = fs.readFileSync(cssPath, "utf-8");
    for (const file of ["tokens", "base", "components", "skeleton", "stats"]) {
      expect(css).toContain(`@import "./${file}.css";`);
    }
    for (const file of [
      "games/quiz",
      "games/grid",
      "games/connections",
      "games/name-guess",
      "games/word-search",
      "games/strands",
      "games/map-pilot",
      "games/timeline",
      "games/crossword",
    ]) {
      expect(css).not.toContain(`@import "./${file}.css";`);
    }
  });

  it.each([
    ["bricolage-grotesque", "BricolageGrotesque-latin-wght.woff2"],
    ["dm-sans", "DMSans-latin-wght.woff2"],
  ])("ships %s as WOFF2 with its license files", (dir, file) => {
    expect(fs.statSync(path.join(fontsDir, dir, file)).size).toBeGreaterThan(1000);
    expect(fs.readFileSync(path.join(fontsDir, dir, "OFL.txt"), "utf-8")).toContain("SIL Open Font License, Version 1.1");
    expect(fs.existsSync(path.join(fontsDir, dir, "AUTHORS.txt"))).toBe(true);
  });

  it("keeps only the fonts the stylesheets use", () => {
    expect(fs.readdirSync(fontsDir).sort()).toEqual(["bricolage-grotesque", "dm-sans"]);
  });
});

describe("Theme Switching and Layout Integration", () => {
  const layoutPath = path.resolve(__dirname, "../layouts/BaseLayout.astro");
  const fontsDir = path.resolve(__dirname, "../../public/fonts");

  it("gives the browser bar the header surface color in each scheme", () => {
    const layout = fs.readFileSync(layoutPath, "utf-8");
    const light = token("color-surface", "light");
    const dark = token("color-surface", "dark");
    expect(layout).toContain(`<meta name="theme-color" media="(prefers-color-scheme: light)" content="${light}" />`);
    expect(layout).toContain(`<meta name="theme-color" media="(prefers-color-scheme: dark)" content="${dark}" />`);
  });

  it("includes storage event listener for kpop-quiz-theme synchronization", () => {
    const layout = fs.readFileSync(layoutPath, "utf-8");
    expect(layout).toContain('window.addEventListener("storage"');
    expect(layout).toContain('"kpop-quiz-theme"');
  });

  it("updates meta theme-color tags dynamically when theme changes", () => {
    const layout = fs.readFileSync(layoutPath, "utf-8");
    expect(layout).toContain(`savedTheme === "dark" ? "${token("color-surface", "dark")}" : "${token("color-surface", "light")}"`);
    expect(layout).toContain(`theme === "dark" ? "${token("color-surface", "dark")}" : "${token("color-surface", "light")}"`);
    expect(layout).toContain('meta[name="theme-color"]');
  });

  it("preloads exactly the font URLs declared in @font-face", () => {
    // A preload whose URL differs from the CSS src (e.g. "[" vs "%5B") is not
    // reused, so the browser downloads the font twice and delays LCP.
    const layout = fs.readFileSync(layoutPath, "utf-8");
    const baseCss = fs.readFileSync(path.resolve(__dirname, "base.css"), "utf-8");
    const cssUrls = [...baseCss.matchAll(/url\("([^"]+\.woff2)"\)/g)].map((m) => m[1]);
    const preloadUrls = [...layout.matchAll(/href=\{`\$\{base\}([^`]+\.woff2)`\}/g)].map((m) => m[1]);
    expect(cssUrls.length).toBeGreaterThan(0);
    expect(preloadUrls.sort()).toEqual(cssUrls.sort());
    for (const url of cssUrls) {
      expect(url).toMatch(/^[\w/.-]+$/);
    }
  });

  it("keeps each self-hosted font under 100 KB", () => {
    for (const file of ["dm-sans/DMSans-latin-wght.woff2", "bricolage-grotesque/BricolageGrotesque-latin-wght.woff2"]) {
      expect(fs.statSync(path.join(fontsDir, file)).size).toBeLessThan(100 * 1024);
    }
  });

  it("formats font README files as markdown tables without unslop patterns", () => {
    const bricolageReadme = fs.readFileSync(path.join(fontsDir, "bricolage-grotesque/README.md"), "utf-8");
    const dmSansReadme = fs.readFileSync(path.join(fontsDir, "dm-sans/README.md"), "utf-8");

    for (const readme of [bricolageReadme, dmSansReadme]) {
      expect(readme).toContain("| Propriedade | Valor |");
      expect(readme).not.toMatch(/^- \*\*/m);
      expect(readme).not.toContain("—");
      expect(readme).not.toContain("–");
    }
  });
});

