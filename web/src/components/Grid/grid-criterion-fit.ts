import type { IntersectionGrid, Locale } from "../../lib/quiz-types";

export type CriterionFit = "row" | "col" | "neither";

export interface GuessCriterionFit {
  rowOk: boolean;
  colOk: boolean;
  fit: CriterionFit;
  rowLabel: string;
  colLabel: string;
}

function idsMatchingCriterion(
  grid: IntersectionGrid,
  axis: "row" | "col",
  index: number,
): Set<string> {
  const ids = new Set<string>();
  for (const cell of grid.cells) {
    if ((axis === "row" ? cell.row_index : cell.col_index) === index) {
      for (const id of cell.valid_entity_ids) ids.add(id);
    }
  }
  return ids;
}

function candidateMatches(
  grid: IntersectionGrid,
  candidateId: string,
  criterionId: string,
  axis: "row" | "col",
  index: number,
): boolean {
  const candidate = grid.candidate_pool.find((item) => item.id === candidateId);
  if (candidate?.matched_criterion_ids) {
    return candidate.matched_criterion_ids.includes(criterionId);
  }
  return idsMatchingCriterion(grid, axis, index).has(candidateId);
}

export function guessCriterionFit(
  grid: IntersectionGrid,
  row: number,
  col: number,
  candidateId: string,
  locale: Locale,
): GuessCriterionFit {
  const rowCriterion = grid.row_criteria[row]!;
  const colCriterion = grid.col_criteria[col]!;
  const rowOk = candidateMatches(grid, candidateId, rowCriterion.id, "row", row);
  const colOk = candidateMatches(grid, candidateId, colCriterion.id, "col", col);
  const fit: CriterionFit = rowOk && !colOk ? "row" : colOk && !rowOk ? "col" : "neither";
  return {
    rowOk,
    colOk,
    fit,
    rowLabel: rowCriterion.label[locale],
    colLabel: colCriterion.label[locale],
  };
}
