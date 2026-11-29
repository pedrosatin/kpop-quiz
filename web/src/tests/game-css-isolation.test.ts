import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../..");
const DIST = join(ROOT, "dist");
const SRC = join(ROOT, "src");

function inlineCss(html: string): string {
  const chunks: string[] = [];
  const re = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  for (const match of html.matchAll(re)) {
    chunks.push(match[1] ?? "");
  }
  return chunks.join("\n");
}

function pageCss(rel: string): string {
  return inlineCss(readFileSync(join(DIST, rel), "utf8"));
}

describe("game CSS is scoped to the page that needs it", () => {
  it("keeps only shared sheets in global.css", () => {
    const css = readFileSync(join(SRC, "styles/global.css"), "utf8");
    expect(css).toContain('@import "./tokens.css";');
    expect(css).toContain('@import "./base.css";');
    expect(css).toContain('@import "./components.css";');
    expect(css).toContain('@import "./stats.css";');
    expect(css).not.toMatch(/@import\s+"\.\/games\//);
  });

  it("imports each game sheet from the game entry that renders it", () => {
    const checks: Array<[string, string[]]> = [
      ["components/Quiz/QuizScreen.tsx", ["styles/games/quiz.css"]],
      ["components/Grid/IntersectionGrid.tsx", ["styles/games/grid.css"]],
      ["components/Connections/ConnectionsGame.tsx", ["styles/games/connections.css"]],
      ["components/Archive/ArchiveListPage.astro", ["styles/archive.css"]],
      ["components/Archive/ArchiveDayPage.astro", ["styles/archive.css"]],
      ["components/NameGuess/NameGuessGame.tsx", ["styles/games/name-guess.css"]],
      ["components/WordSearch/WordSearchGame.tsx", ["styles/games/word-search.css"]],
      ["components/Strands/StrandsGame.tsx", ["styles/games/word-search.css", "styles/games/strands.css"]],
      ["components/MapPilot/MapPilotGame.tsx", ["styles/games/map-pilot.css"]],
      ["components/Timeline/TimelineGame.tsx", ["styles/games/timeline.css"]],
      ["components/Crossword/CrosswordGame.tsx", ["styles/games/crossword.css"]],
      ["components/CodeGroups/CodeGroupsGame.tsx", ["code-groups.css"]],
    ];
    for (const [file, sheets] of checks) {
      const source = readFileSync(join(SRC, file), "utf8");
      for (const sheet of sheets) {
        expect(source, `${file} should import ${sheet}`).toContain(sheet);
      }
    }
  });

  it.skipIf(!existsSync(join(DIST, "pt-br/conexoes/index.html")))(
    "keeps foreign game rules out of Connections HTML in PT-BR and EN",
    () => {
      for (const rel of ["pt-br/conexoes/index.html", "en/connections/index.html"]) {
        const css = pageCss(rel);
        expect(css, rel).toContain(".connections-");
        expect(css, rel).not.toContain(".crossword-");
        expect(css, rel).not.toContain(".strands-");
        expect(css, rel).not.toContain(".timeline-");
        expect(css, rel).not.toContain(".map-pilot-");
        expect(css, rel).not.toContain(".name-guess");
        expect(css, rel).not.toContain(".grid-board");
        expect(css, rel).not.toContain(".decade-options");
        expect(css, rel).not.toContain(".code-groups");
      }
    },
  );

  it.skipIf(!existsSync(join(DIST, "pt-br/grid/arquivo")))(
    "keeps foreign game rules out of a Grade archive day page",
    () => {
      const archiveDir = join(DIST, "pt-br/grid/arquivo");
      const day = readdirSync(archiveDir).find(
        (name) => /^\d{4}-\d{2}-\d{2}$/.test(name) && statSync(join(archiveDir, name)).isDirectory(),
      );
      if (!day) return;
      const rel = `pt-br/grid/arquivo/${day}/index.html`;
      const css = pageCss(rel);
      expect(css, rel).toContain(".grid-board");
      expect(css, rel).not.toContain(".connections-");
      expect(css, rel).not.toContain(".word-search-");
      expect(css, rel).not.toContain(".crossword-");
    },
  );

  it.skipIf(!existsSync(join(DIST, "pt-br/cruzadinha/index.html")))(
    "includes Crossword rules and excludes Strands and Timeline rules",
    () => {
      for (const rel of ["pt-br/cruzadinha/index.html", "en/crossword/index.html"]) {
        const css = pageCss(rel);
        expect(css, rel).toContain(".crossword-");
        expect(css, rel).not.toContain(".strands-");
        expect(css, rel).not.toContain(".timeline-");
        expect(css, rel).not.toContain(".connections-");
        expect(css, rel).not.toContain(".map-pilot-");
      }
    },
  );

  it.skipIf(!existsSync(join(DIST, "pt-br/conexoes/index.html")))(
    "emits shared global CSS before game-specific rules on every game route",
    () => {
      const routes: Array<[string, string]> = [
        ["pt-br/index.html", ".decade-options"],
        ["en/index.html", ".decade-options"],
        ["pt-br/conexoes/index.html", ".connections-"],
        ["en/connections/index.html", ".connections-"],
        ["pt-br/grid/index.html", ".grid-board"],
        ["en/grid/index.html", ".grid-board"],
        ["pt-br/adivinhe/index.html", ".name-guess"],
        ["en/guess/index.html", ".name-guess"],
        ["pt-br/caca-palavras/index.html", ".word-search-"],
        ["en/word-search/index.html", ".word-search-"],
        ["pt-br/palavras-conectadas/index.html", ".strands-"],
        ["en/strands/index.html", ".strands-"],
        ["pt-br/mapa/index.html", ".map-pilot-"],
        ["en/map/index.html", ".map-pilot-"],
        ["pt-br/linha-do-tempo/index.html", ".timeline-"],
        ["en/timeline/index.html", ".timeline-"],
        ["pt-br/cruzadinha/index.html", ".crossword-"],
        ["en/crossword/index.html", ".crossword-"],
      ];
      for (const [rel, marker] of routes) {
        const css = pageCss(rel);
        const sharedAt = css.indexOf(":root{color-scheme");
        const gameAt = css.indexOf(marker);
        expect(sharedAt, `${rel} should include shared global CSS`).toBeGreaterThanOrEqual(0);
        expect(gameAt, `${rel} should include ${marker}`).toBeGreaterThan(sharedAt);
      }
    },
  );
});
