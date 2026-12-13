import { requireDefined } from "../../lib/guards";
import type { IntersectionGrid, Locale } from "../../lib/quiz-types";

export type CriterionFit = "row" | "col" | "neither" | "unknown";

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

export function guessCriterionFit(
  grid: IntersectionGrid,
  row: number,
  col: number,
  candidateId: string,
  locale: Locale,
): GuessCriterionFit {
  const rowCriterion = requireDefined(grid.row_criteria[row], "Missing grid row criterion");
  const colCriterion = requireDefined(grid.col_criteria[col], "Missing grid column criterion");
  const candidate = grid.candidate_pool.find((item) => item.id === candidateId);
  const matchedIds = candidate?.matched_criterion_ids;
  const hasMatchedIds = Array.isArray(matchedIds);
  const rowOk = hasMatchedIds
    ? matchedIds.includes(rowCriterion.id)
    : idsMatchingCriterion(grid, "row", row).has(candidateId);
  const colOk = hasMatchedIds
    ? matchedIds.includes(colCriterion.id)
    : idsMatchingCriterion(grid, "col", col).has(candidateId);
  let fit: CriterionFit;
  if (rowOk && !colOk) fit = "row";
  else if (colOk && !rowOk) fit = "col";
  else if (!rowOk && !colOk && hasMatchedIds) fit = "neither";
  else fit = "unknown";
  return {
    rowOk,
    colOk,
    fit,
    rowLabel: rowCriterion.label[locale],
    colLabel: colCriterion.label[locale],
  };
}
