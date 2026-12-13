import { requireDefined } from "../../lib/guards";
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import {
  cellKey,
  entryCellKeys,
  normalizeCrosswordText,
  type CrosswordEntry,
  type CrosswordPuzzle,
} from "../../data/crossword";
import type {  Messages  } from "../../i18n/catalog-types";

const ARROWS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

export type CrosswordInputs = Record<string, HTMLInputElement | null>;

interface CrosswordGridProps {
  puzzle: CrosswordPuzzle;
  messages: Messages;
  values: Readonly<Record<string, string>>;
  finished: boolean;
  selected: CrosswordEntry;
  inputs: RefObject<CrosswordInputs>;
  /** Squares ("row:col") the last check found wrong or empty. */
  wrongCells: ReadonlySet<string>;
  /** Keeps the last square that had focus, so a check can return to it. */
  cursor: RefObject<string | null>;
  onSelectEntry: (index: number) => void;
  onLetters: (updates: Record<string, string>) => void;
}

/**
 * Letters typed in square `key` of the selected word: the first goes in the
 * square, the rest fill the next squares of the word (a paste or an IME
 * burst). An empty input clears the square.
 */
export function lettersFrom(raw: string, key: string, wordCells: readonly string[]): Record<string, string> {
  const letters = normalizeCrosswordText(raw);
  const offset = wordCells.indexOf(key);
  const updates: Record<string, string> = {};
  for (let i = 0; i < Math.max(1, letters.length) && offset + i < wordCells.length; i++) {
    const cell = wordCells[offset + i] ?? key;
    updates[cell] = letters[i] ?? "";
  }
  return updates;
}

/** The next square in a direction, skipping blocks; null at the edge. */
export function nextSquare(puzzle: CrosswordPuzzle, inputs: CrosswordInputs, row: number, col: number, [dr, dc]: [number, number]): HTMLInputElement | null {
  for (let step = 1; step < Math.max(puzzle.rows, puzzle.cols); step++) {
    const r = row + dr * step;
    const c = col + dc * step;
    if (r < 0 || r >= puzzle.rows || c < 0 || c >= puzzle.cols) return null;
    const next = inputs[cellKey(r, c)];
    if (next) return next;
  }
  return null;
}

function overlaysOver(rect: DOMRect, inside: Element): DOMRect[] {
  const found: DOMRect[] = [];
  for (const overlay of [document.querySelector('.consent-banner'), inside.closest('.crossword')?.querySelector('.crossword-actions')]) {
    if (!overlay || !['fixed', 'sticky'].includes(getComputedStyle(overlay).position)) continue;
    const box = overlay.getBoundingClientRect();
    if (box.left < rect.right && box.right > rect.left) found.push(box);
  }
  return found;
}

const topOf = (overlays: DOMRect[]) => Math.min(window.innerHeight, ...overlays.map((box) => box.top));

interface Span {
  left: number;
  right: number;
}

/**
 * How far the grid must scroll sideways so a square sits inside the frame,
 * clear of the fade on that side: negative to the left, 0 when it shows.
 * The browser stops the scroll at either end, where the fade is gone.
 */
export function sidewaysOffset(square: Span, frame: Span, fade: number): number {
  if (square.left - fade < frame.left) return square.left - fade - frame.left;
  if (square.right + fade > frame.right) return square.right + fade - frame.right;
  return 0;
}

/** Whether squares hide past the start or the end of a scrolled grid; 1px absorbs rounding. */
export function hiddenSides(scrollLeft: number, scrollWidth: number, clientWidth: number): { start: boolean; end: boolean } {
  return { start: scrollLeft > 1, end: scrollLeft + clientWidth < scrollWidth - 1 };
}

function keepSquareInFrame(input: HTMLInputElement): void {
  const grid = input.closest<HTMLElement>('.crossword-grid');
  const frame = grid?.parentElement;
  if (!grid || !frame || grid.scrollWidth <= grid.clientWidth) return;
  const cell = requireDefined(input.parentElement, "Missing crossword square for input");
  const square = cell.getBoundingClientRect();
  const fade = parseFloat(getComputedStyle(frame, '::after').width) || 0;
  const offset = sidewaysOffset(square, frame.getBoundingClientRect(), fade);
  if (offset) grid.scrollBy({ left: offset, behavior: 'instant' });
}

function keepSquareVisible(input: HTMLInputElement): void {
  requestAnimationFrame(() => {
    if (document.activeElement !== input) return;
    keepSquareInFrame(input);
    const rect = input.getBoundingClientRect();
    if (!rect.width) return;
    const offset = Math.max(0, rect.bottom - topOf(overlaysOver(rect, input)) + 8) || Math.min(0, rect.top - 8);
    if (offset) window.scrollBy({ top: offset, behavior: 'instant' });
  });
}

/**
 * Picking a clue from the list, below the grid on a phone, brings the
 * active clue and the whole grid back on screen when both fit above the
 * bar. The room counts the bar as stuck to the foot of the screen, where it
 * sits once the board is in view, even if the list scrolled it into its own
 * place. A board taller than the room, as a wide grid of 48px squares under
 * an open consent banner, still shows the clue on top when the focused
 * square lands above the bar; otherwise keepSquareVisible shows the square.
 */
export function revealBoard(board: HTMLElement, square: Element | null = null): void {
  const rect = board.getBoundingClientRect();
  const overlays = overlaysOver(rect, board);
  const room = window.innerHeight - overlays.reduce((sum, box) => sum + box.height, 0) - 16;
  const bottom = rect.height <= room ? rect.bottom : square?.getBoundingClientRect().bottom;
  if (bottom === undefined || bottom - rect.top > room) return;
  if (rect.top >= 0 && bottom <= topOf(overlays)) return;
  window.scrollBy({ top: rect.top - 8, behavior: 'instant' });
}

function eraseSquare(key: string, input: HTMLInputElement, wordCells: readonly string[], inputs: CrosswordInputs, onLetters: CrosswordGridProps['onLetters']): void {
  const target = input.value ? key : wordCells[wordCells.indexOf(key) - 1];
  if (!target) return;
  onLetters({ [target]: '' });
  const square = requireDefined(inputs[target], "Missing input for crossword square");
  square.value = '';
  square.focus();
  keepSquareVisible(square);
}

/**
 * A second tap or click on the square that already has focus switches to the
 * other word through it, as in the NYT Mini. The press records whether the
 * square had focus before it, because the click comes after the press focused it.
 */
export function useDirectionToggle(puzzle: CrosswordPuzzle, selected: CrosswordEntry, onSelectEntry: (index: number) => void) {
  const focusedAtPress = useRef<string | null>(null);
  const press = (key: string, input: HTMLInputElement | null) => {
    focusedAtPress.current = input !== null && document.activeElement === input ? key : null;
  };
  const click = (key: string, clues: readonly CrosswordEntry[]) => {
    const again = focusedAtPress.current === key;
    focusedAtPress.current = null;
    const other = otherWord(clues, selected);
    if (again && other) onSelectEntry(puzzle.entries.indexOf(other));
  };
  return { press, click };
}

/** The other word through a crossing square, or null outside a crossing. */
export function otherWord(clues: readonly CrosswordEntry[], selected: CrosswordEntry): CrosswordEntry | null {
  if (clues.length < 2 || !clues.includes(selected)) return null;
  return clues.find((entry) => entry !== selected) ?? null;
}

function useHiddenSides(grid: RefObject<HTMLDivElement>, frame: RefObject<HTMLDivElement>, columns: number) {
  useEffect(() => {
    const box = grid.current;
    const marked = frame.current;
    if (!box || !marked) return;
    const update = () => {
      const { start, end } = hiddenSides(box.scrollLeft, box.scrollWidth, box.clientWidth);
      marked.toggleAttribute('data-more-start', start);
      marked.toggleAttribute('data-more-end', end);
    };
    update();
    box.addEventListener('scroll', update, { passive: true });
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    resize?.observe(box);
    return () => {
      box.removeEventListener('scroll', update);
      resize?.disconnect();
    };
  }, [grid, frame, columns]);
}

export function CrosswordGrid({ puzzle, messages, values, finished, selected, inputs, wrongCells, cursor, onSelectEntry, onLetters }: CrosswordGridProps) {
  const selectedCells = entryCellKeys(selected);
  const nextKey = finished ? null : selectedCells.find((key) => !values[key]) ?? null;
  const grid = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  useHiddenSides(grid, frame, puzzle.cols);
  const toggle = useDirectionToggle(puzzle, selected, onSelectEntry);
  const direction = (entry: CrosswordEntry) => (entry.direction === "across" ? messages.crosswordAcross : messages.crosswordDown);

  const onInput = (key: string, input: HTMLInputElement) => {
    const typed = normalizeCrosswordText(input.value).length;
    const updates = lettersFrom(input.value, key, selectedCells);
    input.value = updates[key] ?? "";
    onLetters(updates);
    keepSquareVisible(input);
    if (!typed) return;
    const nextIndex = Math.min(selectedCells.indexOf(key) + typed, selectedCells.length - 1);
    const next = requireDefined(selectedCells[nextIndex], "Missing crossword square for typed letters");
    inputs.current?.[next]?.focus();
  };

  const onKeyDown = (row: number, col: number, event: KeyboardEvent) => {
    if (event.key === 'Backspace') {
      event.preventDefault();
      eraseSquare(cellKey(row, col), event.currentTarget as HTMLInputElement, selectedCells, requireDefined(inputs.current, "Missing crossword inputs"), onLetters);
      return;
    }
    const delta = ARROWS[event.key];
    if (!delta) return;
    event.preventDefault();
    nextSquare(puzzle, inputs.current ?? {}, row, col, delta)?.focus();
  };

  return (
    <div class="crossword-grid-frame" ref={frame}>
      <div
        ref={grid}
        class="crossword-grid"
        role="group"
        aria-label={messages.crosswordBoardLabel}
        style={{ "--crossword-rows": String(puzzle.rows), "--crossword-cols": String(puzzle.cols) }}
      >
        {Array.from({ length: puzzle.rows * puzzle.cols }, (_, index) => {
          const r = Math.floor(index / puzzle.cols);
          const c = index % puzzle.cols;
          const k = cellKey(r, c);
          const cell = puzzle.cells.find((x) => x.row === r && x.col === c);
          if (!cell) return <span key={k} class="crossword-block" aria-hidden="true" />;
          const clues = puzzle.entries.filter((e) => entryCellKeys(e).includes(k));
          return (
            <CrosswordSquare
              key={k}
              number={puzzle.entries.find((e) => e.row === r && e.col === c)?.number}
              label={messages.crosswordCellLabel(r + 1, c + 1, clues.map((e) => `${e.number} ${direction(e)}`).join("; "))}
              value={finished ? cell.answer : values[k] ?? ""}
              finished={finished}
              highlighted={selectedCells.includes(k)}
              next={k === nextKey}
              wrong={wrongCells.has(k)}
              inputRef={(el) => {
                if (inputs.current) inputs.current[k] = el;
              }}
              onPress={() => toggle.press(k, inputs.current?.[k] ?? null)}
              onFocus={(input) => {
                cursor.current = k;
                input.select();
                if (!clues.includes(selected)) {
                  const firstClue = requireDefined(clues[0], "Missing clue for crossword square");
                  onSelectEntry(puzzle.entries.indexOf(firstClue));
                }
                keepSquareVisible(input);
              }}
              onClick={() => toggle.click(k, clues)}
              onInput={(input) => onInput(k, input)}
              onKeyDown={(event) => onKeyDown(r, c, event)}
            />
          );
        })}
      </div>
    </div>
  );
}

interface CrosswordSquareProps {
  number: number | undefined;
  label: string;
  value: string;
  finished: boolean;
  highlighted: boolean;
  next?: boolean;
  wrong: boolean;
  inputRef: (el: HTMLInputElement | null) => void;
  onPress: () => void;
  onFocus: (input: HTMLInputElement) => void;
  onClick: () => void;
  onInput: (input: HTMLInputElement) => void;
  onKeyDown: (event: KeyboardEvent) => void;
}

/** "selected" for the squares of the chosen word, "is-wrong" for a square the last check marked. */
export function squareClass(finished: boolean, highlighted: boolean, wrong: boolean, next = false): string {
  if (finished) return "crossword-cell";
  return `crossword-cell${highlighted ? " selected" : ""}${next ? " is-next" : ""}${wrong ? " is-wrong" : ""}`;
}

/**
 * Releasing the mouse on the square that has focus keeps its letter
 * selected. Otherwise Chrome collapses the selection to the caret after the
 * click handler has selected it, and the next letter lands beside the old one.
 */
export function keepSelection(event: MouseEvent): void {
  const input = (event.currentTarget as HTMLElement).querySelector("input");
  if (input && document.activeElement === input) event.preventDefault();
}

function CrosswordSquare(props: CrosswordSquareProps) {
  const wrong = props.wrong && !props.finished;
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- o rótulo só repassa o ponteiro para o input da casa; o teclado opera o input
    <label class={squareClass(props.finished, props.highlighted, props.wrong, props.next)} onPointerDown={props.onPress} onMouseUp={keepSelection}>
      {props.number !== undefined && <span aria-hidden="true">{props.number}</span>}
      <input
        ref={props.inputRef}
        aria-label={props.label}
        value={props.value}
        disabled={props.finished}
        aria-invalid={wrong ? "true" : undefined}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="characters"
        spellcheck={false}
        inputMode="text"
        onFocus={(event) => props.onFocus(event.currentTarget)}
        onClick={(event) => {
          props.onClick();
          event.currentTarget.select();
        }}
        onInput={(event) => props.onInput(event.currentTarget)}
        onKeyDown={props.onKeyDown}
      />
    </label>
  );
}
