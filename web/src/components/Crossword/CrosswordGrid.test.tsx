import { act, cleanup, fireEvent, render, screen } from '@testing-library/preact';
import { useRef, useState } from 'preact/hooks';
import { afterEach, expect, it, vi } from 'vitest';
import publishedJson from '../../../public/data/crossword-pilot.json';
import type { CrosswordPuzzle } from '../../data/crossword';
import { getMessages } from '../../i18n/catalog';
import { CrosswordGrid, hiddenSides, revealBoard, sidewaysOffset, type CrosswordInputs } from './CrosswordGrid';

const puzzle = publishedJson as unknown as CrosswordPuzzle;
function Grid({ wrongCells = new Set<string>() }: { wrongCells?: ReadonlySet<string> } = {}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [active, select] = useState(1);
  const inputs = useRef<CrosswordInputs>({});
  const cursor = useRef<string | null>(null);
  return <section class="crossword">
    <CrosswordGrid puzzle={puzzle} messages={getMessages('en')} values={values} finished={false}
      selected={puzzle.entries[active]!} inputs={inputs} wrongCells={wrongCells} cursor={cursor} onSelectEntry={select}
      onLetters={updates => setValues(previous => ({ ...previous, ...updates }))} />
    <div class="crossword-actions" style={{ position: 'sticky' }} />
  </section>;
}
const square = (row: number, col: number) => screen.getByRole('textbox', { name: new RegExp(`^Row ${row}, column ${col}\\.`) }) as HTMLInputElement;
const frame = () => act(() => new Promise<void>(resolve => requestAnimationFrame(() => resolve())));
afterEach(() => vi.restoreAllMocks());

it('deletes the current letter, then the previous square without leaving the selected word', async () => {
  render(<Grid />);
  square(1, 1).focus();
  fireEvent.input(square(1, 1), { target: { value: 'bt' } });
  expect(square(3, 1)).toHaveFocus();
  fireEvent.keyDown(square(3, 1), { key: 'Backspace' });
  expect(square(2, 1)).toHaveFocus();
  expect(square(2, 1)).toHaveValue('');
  fireEvent.keyDown(square(2, 1), { key: 'Backspace', repeat: true });
  expect(square(1, 1)).toHaveFocus();
  expect(square(1, 1)).toHaveValue('');
  fireEvent.keyDown(square(1, 1), { key: 'Backspace', repeat: true });
  expect(square(1, 1)).toHaveFocus();
  fireEvent.input(square(1, 1), { target: { value: 'b' } });
  fireEvent.keyDown(square(1, 1), { key: 'Backspace' });
  expect(square(1, 1)).toHaveValue('');
  await frame();
});

it('scrolls the focused square above a sticky bar and ignores frames for the previous focus', async () => {
  render(<Grid />);
  const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const top = this.classList.contains('crossword-actions') ? 600 : 650;
    return { top, bottom: top + 44, left: 10, right: 54, width: 44, height: 44, x: 10, y: top, toJSON() {} };
  });
  square(1, 1).focus();
  square(2, 1).focus();
  await frame();
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 102, behavior: 'instant' });
});

it('ignores a side panel outside the square and scrolls a square above the viewport back down', async () => {
  render(<Grid />);
  const scroll = vi.spyOn(window, 'scrollBy').mockImplementation(() => {});
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const bar = this.classList.contains('crossword-actions');
    const top = bar ? 600 : -20;
    const left = bar ? 500 : 10;
    return { top, bottom: top + 44, left, right: left + 44, width: 44, height: 44, x: left, y: top, toJSON() {} };
  });
  square(1, 1).focus();
  await frame();
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: -28, behavior: 'instant' });
});

const inWord = (row: number, col: number) => square(row, col).closest('label')!.classList.contains('selected');

/**
 * A tap or click: the press on the square, focus, then the click. The browser
 * puts the caret where the press landed before the click, here before the letter.
 */
function press(input: HTMLInputElement) {
  fireEvent.pointerDown(input);
  input.focus();
  input.setSelectionRange(0, 0);
  fireEvent.click(input);
}

/** Types a letter over the selection, as a keyboard does. */
function typeLetter(input: HTMLInputElement, letter: string) {
  const { value, selectionStart, selectionEnd } = input;
  fireEvent.input(input, { target: { value: value.slice(0, selectionStart ?? 0) + letter + value.slice(selectionEnd ?? value.length) } });
}

it('switches the word through a crossing when the focused square is pressed again', async () => {
  render(<Grid />);
  // Row 1, column 1 starts 1 Across (BTS) and 1 Down (BTOB); 1 Down is selected.
  press(square(1, 1));
  expect(inWord(2, 1)).toBe(true);
  expect(inWord(1, 2)).toBe(false);
  press(square(1, 1));
  expect(inWord(1, 2)).toBe(true);
  expect(inWord(2, 1)).toBe(false);
  expect(square(1, 1)).toHaveFocus();
  press(square(1, 1));
  expect(inWord(2, 1)).toBe(true);
  await frame();
});

it('replaces the letter of a filled crossing after a second press instead of spilling it', async () => {
  render(<Grid />);
  // Q in row 1, column 1, then back to it and again to switch to 1 Across.
  square(1, 1).focus();
  typeLetter(square(1, 1), 'q');
  press(square(1, 1));
  press(square(1, 1));
  expect(inWord(1, 2)).toBe(true);
  expect(square(1, 1).selectionStart).toBe(0);
  expect(square(1, 1).selectionEnd).toBe(1);
  // Releasing the mouse on the focused square keeps its selection.
  expect(fireEvent.mouseUp(square(1, 1))).toBe(false);
  expect(fireEvent.mouseUp(square(1, 2))).toBe(true);
  typeLetter(square(1, 1), 'b');
  expect(square(1, 1)).toHaveValue('B');
  expect(square(1, 2)).toHaveValue('');
  expect(square(2, 1)).toHaveValue('');
  await frame();
});

it('keeps the word when a square outside a crossing is pressed again', async () => {
  render(<Grid />);
  press(square(2, 1));
  press(square(2, 1));
  expect(inWord(2, 1)).toBe(true);
  expect(inWord(1, 2)).toBe(false);
  await frame();
});

it('marks the squares of the last check as invalid', () => {
  render(<Grid wrongCells={new Set(['0:1', '5:2'])} />);
  expect(square(1, 2)).toHaveAttribute('aria-invalid', 'true');
  expect(square(1, 2).closest('label')).toHaveClass('is-wrong');
  expect(square(6, 3)).toHaveAttribute('aria-invalid', 'true');
  expect(square(1, 1)).not.toHaveAttribute('aria-invalid');
  expect(document.querySelectorAll('[aria-invalid="true"]')).toHaveLength(2);
});

/**
 * A board measuring `top` to `top + height` and a 174px sticky bar in a 740px
 * window, stuck at 566px or, at the end of the page, in its own place. The
 * focused square inside the board starts `squareAt` below its top.
 */
function boardAt(top: number, height: number, barTop = 566, squareAt = 109) {
  const { container } = render(<section class="crossword">
    <div class="crossword-board"><input class="focused" /></div>
    <div class="crossword-actions" style={{ position: 'sticky' }} />
  </section>);
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(740);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const [t, h] = this.classList.contains('crossword-actions') ? [barTop, 174] : this.classList.contains('focused') ? [top + squareAt, 48] : [top, height];
    return { top: t, bottom: t + h, left: 0, right: 360, width: 360, height: h, x: 0, y: t, toJSON() {} };
  });
  return {
    board: container.querySelector<HTMLElement>('.crossword-board')!,
    square: container.querySelector<HTMLElement>('.focused')!,
    scroll: vi.spyOn(window, 'scrollBy').mockImplementation(() => {}),
  };
}

it('brings the active clue and the grid above the bar when a clue is picked below them', () => {
  const { board, scroll } = boardAt(-84, 390);
  revealBoard(board);
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: -92, behavior: 'instant' });
});

it('counts the bar as stuck when the list scrolled it into its own place', () => {
  const { board, scroll } = boardAt(-308, 365, 344);
  revealBoard(board);
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: -316, behavior: 'instant' });
});

it('leaves a board already on screen, or one taller than the room above the bar, where it is', () => {
  for (const [top, height] of [[20, 390], [-84, 560]] as const) {
    cleanup();
    vi.restoreAllMocks();
    const { board, scroll } = boardAt(top, height);
    revealBoard(board);
    expect(scroll).not.toHaveBeenCalled();
  }
});

it('brings the clue of a board taller than the room on top when the focused square lands above the bar', () => {
  const { board, square, scroll } = boardAt(-103, 600);
  revealBoard(board, square);
  expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: -111, behavior: 'instant' });
});

it('leaves a taller board to keepSquareVisible when the focused square would land under the bar, or the clue already shows', () => {
  for (const [top, squareAt] of [[-103, 520], [8, 109]] as const) {
    cleanup();
    vi.restoreAllMocks();
    const { board, square, scroll } = boardAt(top, 600, 566, squareAt);
    revealBoard(board, square);
    expect(scroll).not.toHaveBeenCalled();
  }
});

it('scrolls a square hidden past either side of the frame back in, clear of the fade', () => {
  const frame = { left: 20, right: 300 };
  expect(sidewaysOffset({ left: 270, right: 318 }, frame, 24)).toBe(42);
  expect(sidewaysOffset({ left: -30, right: 18 }, frame, 24)).toBe(-74);
  expect(sidewaysOffset({ left: 100, right: 148 }, frame, 24)).toBe(0);
  expect(sidewaysOffset({ left: 44, right: 252 }, frame, 24)).toBe(0);
});

it('marks the sides of a scrolled grid that hide squares', () => {
  expect(hiddenSides(0, 400, 400)).toEqual({ start: false, end: false });
  expect(hiddenSides(0, 464, 296)).toEqual({ start: false, end: true });
  expect(hiddenSides(80, 464, 296)).toEqual({ start: true, end: true });
  expect(hiddenSides(167.5, 464, 296)).toEqual({ start: true, end: false });
});
