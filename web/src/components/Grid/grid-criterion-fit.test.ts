import { describe, expect, it } from "vitest";
import type { IntersectionGrid } from "../../lib/quiz-types";
import validGridJson from "../../tests/fixtures/grid.daily.json";
import { guessCriterionFit } from "./grid-criterion-fit";

const grid = validGridJson as IntersectionGrid;

function idOf(name: string): string {
  const found = grid.candidate_pool.find((item) => item.canonical_name === name);
  if (!found) throw new Error(`missing ${name}`);
  return found.id;
}

describe("guessCriterionFit", () => {
  it("marks only the row criterion when the group fits the row", () => {
    const fit = guessCriterionFit(grid, 0, 0, idOf("BLACKPINK"), "pt-BR");
    expect(fit).toMatchObject({
      rowOk: true,
      colOk: false,
      fit: "row",
      rowLabel: "Formado nos anos 2010",
      colLabel: "JYP Entertainment",
    });
  });

  it("marks only the column criterion when the group fits the column", () => {
    const fit = guessCriterionFit(grid, 0, 0, idOf("Wonder Girls"), "en");
    expect(fit).toMatchObject({
      rowOk: false,
      colOk: true,
      fit: "col",
      rowLabel: "Formed in the 2010s",
      colLabel: "JYP Entertainment",
    });
  });

  it("marks neither when the group fits none of the cell criteria", () => {
    const fit = guessCriterionFit(grid, 0, 0, idOf("SHINee"), "pt-BR");
    expect(fit).toMatchObject({
      rowOk: false,
      colOk: false,
      fit: "neither",
      rowLabel: "Formado nos anos 2010",
      colLabel: "JYP Entertainment",
    });
  });
});
