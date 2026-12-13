import type { Ref } from "preact";
import type { GridCriterionCategory, IntersectionGrid, Locale } from "../../lib/quiz-types";
import { buildLocalizedDisplayNames } from "../../lib/display-name";
import type {  Messages  } from "../../i18n/catalog-types";
import { cellKey, type CellCoordinates, type GridCellState } from "./types";
import { GridCell } from "./GridCell";

export interface GridBoardProps {
  grid: IntersectionGrid;
  cellStates: Record<string, GridCellState>;
  selectedCell: CellCoordinates | null;
  onSelectCell: (row: number, col: number, event: MouseEvent) => void;
  disabled: boolean;
  boardRef?: Ref<HTMLDivElement>;
  locale: Locale;
  messages: Messages;
  /** Show the first accepted answer in every unsolved cell (give-up). */
  revealed?: boolean;
}

function categoryBadge(category: GridCriterionCategory, messages: Messages): string {
  switch (category) {
    case "formed_on":
      return messages.gridCategoryFormation;
    case "record_label":
      return messages.gridCategoryAgency;
    case "has_member":
      return messages.gridCategoryMembers;
  }
}

export function GridBoard({
  grid,
  cellStates,
  selectedCell,
  onSelectCell,
  disabled,
  boardRef,
  locale,
  messages,
  revealed = false,
}: GridBoardProps) {
  const candidateNames = buildLocalizedDisplayNames(grid.candidate_pool, locale);
  const revealedNameFor = (rowIdx: number, colIdx: number): string | undefined => {
    if (!revealed) return undefined;
    const cell = grid.cells.find((c) => c.row_index === rowIdx && c.col_index === colIdx);
    const first = cell?.valid_entity_ids[0];
    return first ? candidateNames.get(first) : undefined;
  };
  const handleKeyDown = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement | null;
    if (!target || !target.hasAttribute("data-row")) return;

    const row = Number.parseInt(target.getAttribute("data-row") || "0", 10);
    const col = Number.parseInt(target.getAttribute("data-col") || "0", 10);

    let targetRow = row;
    let targetCol = col;

    if (e.key === "ArrowUp" && row > 0) {
      targetRow = row - 1;
      e.preventDefault();
    } else if (e.key === "ArrowDown" && row < 2) {
      targetRow = row + 1;
      e.preventDefault();
    } else if (e.key === "ArrowLeft" && col > 0) {
      targetCol = col - 1;
      e.preventDefault();
    } else if (e.key === "ArrowRight" && col < 2) {
      targetCol = col + 1;
      e.preventDefault();
    } else {
      return;
    }

    const selector = `button[data-row="${targetRow}"][data-col="${targetCol}"]`;
    const nextBtn = target.closest("table")?.querySelector<HTMLButtonElement>(selector);
    nextBtn?.focus();
  };

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- as setas do grid são tratadas no contêiner, a partir do botão da célula focada
    <div class="grid-board-wrapper" {...(boardRef ? { ref: boardRef } : {})} onKeyDown={handleKeyDown}>
      <table class="grid-board-table" role="grid" aria-label={messages.gridTitle}>{/* oxlint-disable-line jsx-a11y/no-noninteractive-element-to-interactive-role -- tabela com role=grid: padrão ARIA de grade navegável por setas */}
        <caption class="visually-hidden">{messages.gridIntro}</caption>
        <thead>
          <tr>
            <th scope="col" class="grid-corner-cell">
              <span class="visually-hidden">{messages.gridAxesHeader}</span>
            </th>
            {grid.col_criteria.map((colCrit, colIdx) => (
              <th scope="col" key={colCrit.id} class="grid-col-header" id={`col-header-${colIdx}`}>
                <span class="criterion-category">{categoryBadge(colCrit.category, messages)}</span>
                <span class="criterion-label">{colCrit.label[locale]}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.row_criteria.map((rowCrit, rowIdx) => (
            <tr key={rowCrit.id}>
              <th scope="row" class="grid-row-header" id={`row-header-${rowIdx}`}>
                <span class="criterion-category">{categoryBadge(rowCrit.category, messages)}</span>
                <span class="criterion-label">{rowCrit.label[locale]}</span>
              </th>
              {[0, 1, 2].map((colIdx) => {
                const key = cellKey(rowIdx, colIdx);
                const cellState = cellStates[key] || { solved: false, failed: false };
                const isSelected = selectedCell?.row === rowIdx && selectedCell?.col === colIdx;
                const colCrit = grid.col_criteria[colIdx]!;

                return (
                  <td key={colIdx} class="grid-cell-wrapper" role="gridcell">
                    <GridCell
                      row={rowIdx}
                      col={colIdx}
                      rowCriterion={rowCrit}
                      colCriterion={colCrit}
                      cellState={cellState}
                      isSelected={isSelected}
                      disabled={disabled}
                      onSelect={(event) => onSelectCell(rowIdx, colIdx, event)}
                      locale={locale}
                      messages={messages}
                      revealedName={revealedNameFor(rowIdx, colIdx)}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
