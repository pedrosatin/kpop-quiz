import { existsSync, readFileSync } from "node:fs";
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
      ["components/Connections/ArchiveListPage.astro", ["styles/games/connections.css"]],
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
});
