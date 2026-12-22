import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../..");
const SRC = join(ROOT, "src");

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
});
