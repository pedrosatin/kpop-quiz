import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/preact";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Locale, TimelinePuzzle } from "../../lib/quiz-types";
import fixture from "../../tests/fixtures/timeline.daily.json";
import { onDay } from "../../test/stale-daily";
import { TimelineBoard } from "./TimelineBoard";
import { TimelineCard } from "./TimelineCard";
import { TimelineGame } from "./TimelineGame";
import { getCanonicalChronologicalOrder } from "./timeline-utils";
import { RESULT_GUARD_MS } from "../Results/use-result-action-guard";

// Pins the rendered DOM, the focused element and the saved board of every
// timeline state, so splitting the board and the cards can be checked against
// the code it replaces.

const puzzle = fixture as unknown as TimelinePuzzle;
const storageKey = `kpop-timeline-${puzzle.puzzle_id}`;

const labels = {
  "pt-BR": { submit: "Verificar ordem", giveUp: "Desistir", confirmGiveUp: "Sim, desistir", up: "para cima", down: "para baixo" },
  en: { submit: "Check order", giveUp: "Give up", confirmGiveUp: "Yes, give up", up: "up", down: "down" },
} as const;

const shareLabels = { "pt-BR": "Copiar resultado", en: "Copy result" } as const;

function describeFocus(): string {
  const element = document.activeElement;
  if (!element || element === document.body) return "body";
  const id = element.id ? `#${element.id}` : "";
  const name = element.getAttribute("aria-label") ?? element.textContent;
  return `${element.tagName.toLowerCase()}${id} ${JSON.stringify(name)}`;
}

/** The game as the player meets it: markup, focus and the saved board. */
function capture(container: Element) {
  const saved = localStorage.getItem(storageKey);
  return { html: container.innerHTML, focus: describeFocus(), saved: saved ? JSON.parse(saved) : null };
}

const CARD_HEIGHT = 80;
const CARD_GAP = 8;

function mockCardLayout() {
  const list = screen.getByRole("list");
  vi.spyOn(list, "getBoundingClientRect").mockImplementation(() => ({
    x: 0,
    y: 100,
    top: 100,
    bottom: 100 + list.children.length * (CARD_HEIGHT + CARD_GAP),
    left: 0,
    right: 360,
    width: 360,
    height: list.children.length * (CARD_HEIGHT + CARD_GAP),
    toJSON: () => ({}),
  }));
  Array.from(list.children).forEach((card, idx) => {
    vi.spyOn(card, "getBoundingClientRect").mockImplementation(() => {
      const currentIdx = Array.from(list.children).indexOf(card);
      const baseTop = 100 + (currentIdx >= 0 ? currentIdx : idx) * (CARD_HEIGHT + CARD_GAP);
      const match = /translateY\((-?\d+(?:\.\d+)?)px\)/.exec((card as HTMLElement).style.transform);
      const shift = match ? Number(match[1]) : 0;
      const y = baseTop + shift;
      return {
        x: 0,
        y,
        top: y,
        bottom: y + CARD_HEIGHT,
        left: 0,
        right: 360,
        width: 360,
        height: CARD_HEIGHT,
        toJSON: () => ({}),
      };
    });
  });
}

function cardCenterY(index: number): number {
  return 100 + index * (CARD_HEIGHT + CARD_GAP) + CARD_HEIGHT / 2;
}

function pointerDrag(from: number, to: number, pointerId = 1) {
  const startY = cardCenterY(from);
  const endY = cardCenterY(to);
  fireEvent.pointerDown(cards()[from]!, { pointerId, pointerType: "mouse", button: 0, clientX: 50, clientY: startY });
  fireEvent.pointerMove(window, { pointerId, pointerType: "mouse", clientX: 50, clientY: startY + 12 });
  fireEvent.pointerMove(window, { pointerId, pointerType: "mouse", clientX: 50, clientY: endY });
  fireEvent.pointerUp(window, { pointerId, pointerType: "mouse", clientX: 50, clientY: endY });
}

/** The text the share button copies, read from a clipboard stub once the click guard is over. */
async function copiedShareText(locale: Locale): Promise<string> {
  const writeText = vi.fn<Clipboard["writeText"]>().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.spyOn(performance, "now").mockReturnValue(1000 + RESULT_GUARD_MS);
  fireEvent.click(screen.getByRole("button", { name: shareLabels[locale] }));
  await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
  return writeText.mock.calls[0]![0];
}

/** Enter on a button as a browser delivers it: keydown, then click unless prevented. */
function pressEnter(target: HTMLElement) {
  if (fireEvent.keyDown(target, { key: "Enter", code: "Enter" })) fireEvent.click(target);
}

const cards = () => screen.getAllByRole("listitem");
const cardIds = () => cards().map((card) => card.getAttribute("data-testid"));

function moveToSolution() {
  const canonical = getCanonicalChronologicalOrder(puzzle.events);
  for (const [target, event] of canonical.entries()) {
    let current = cardIds().indexOf(`timeline-card-${event.id}`);
    while (current > target) {
      fireEvent.click(document.getElementById(`timeline-move-up-${event.id}`)!);
      current--;
    }
  }
}

beforeEach(() => {
  localStorage.clear();
  onDay(puzzle.reference_date);
  vi.spyOn(performance, "now").mockReturnValue(1000);
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("timeline characterization", () => {
  it.each(["pt-BR", "en"] as const)("renders the board, drag and keyboard states the same way in %s", (locale: Locale) => {
    const l = labels[locale];
    const first = render(<TimelineGame locale={locale} puzzle={puzzle} />);
    mockCardLayout();
    expect(capture(first.container)).toMatchSnapshot("01 initial");

    const startY = cardCenterY(3);
    const overY = cardCenterY(1);
    fireEvent.pointerDown(cards()[3]!, { pointerId: 1, pointerType: "mouse", button: 0, clientX: 50, clientY: startY });
    fireEvent.pointerMove(window, { pointerId: 1, pointerType: "mouse", clientX: 50, clientY: startY - 12 });
    expect(capture(first.container)).toMatchSnapshot("02 card selected");

    fireEvent.pointerMove(window, { pointerId: 1, pointerType: "mouse", clientX: 50, clientY: overY });
    expect(capture(first.container)).toMatchSnapshot("03 dragging over another card");

    fireEvent.pointerUp(window, { pointerId: 1, pointerType: "mouse", clientX: 50, clientY: overY });
    expect(capture(first.container)).toMatchSnapshot("05 dropped");

    const up = within(cards()[4]!).getByRole("button", { name: new RegExp(`${l.up}"?$`) });
    up.focus();
    pressEnter(up);
    expect(capture(first.container)).toMatchSnapshot("06 keyboard move up");

    const toTop = within(cards()[1]!).getByRole("button", { name: new RegExp(`${l.up}"?$`) });
    toTop.focus();
    pressEnter(toTop);
    expect(capture(first.container)).toMatchSnapshot("07 keyboard move to the top");

    const toBottom = within(cards()[3]!).getByRole("button", { name: new RegExp(`${l.down}"?$`) });
    toBottom.focus();
    pressEnter(toBottom);
    expect(capture(first.container)).toMatchSnapshot("08 keyboard move to the bottom");

    const repeated = within(cards()[2]!).getByRole("button", { name: new RegExp(`${l.down}"?$`) });
    expect(fireEvent.keyDown(repeated, { key: "Enter", code: "Enter", repeat: true })).toBe(false);
    first.unmount();

    const second = render(<TimelineGame locale={locale} puzzle={puzzle} />);
    expect(capture(second.container)).toMatchSnapshot("09 draft restored");
  });

  it.each(["pt-BR", "en"] as const)("renders a wrong check and the restored loss the same way in %s", async (locale: Locale) => {
    const l = labels[locale];
    const first = render(<TimelineGame locale={locale} puzzle={puzzle} />);
    fireEvent.click(within(cards()[4]!).getByRole("button", { name: new RegExp(`${l.up}"?$`) }));
    fireEvent.click(screen.getByRole("button", { name: l.submit }));
    await screen.findByTestId("game-result");
    expect(capture(first.container)).toMatchSnapshot("10 check wrong");
    expect(await copiedShareText(locale)).toMatchSnapshot("10 share text");
    first.unmount();

    const second = render(<TimelineGame locale={locale} puzzle={puzzle} />);
    await screen.findByTestId("game-result");
    expect(capture(second.container)).toMatchSnapshot("11 loss restored");
  });

  it.each(["pt-BR", "en"] as const)("renders a right check and the restored win the same way in %s", async (locale: Locale) => {
    const l = labels[locale];
    const first = render(<TimelineGame locale={locale} puzzle={puzzle} />);
    moveToSolution();
    expect(capture(first.container)).toMatchSnapshot("12 board in the right order");

    fireEvent.click(screen.getByRole("button", { name: l.submit }));
    await screen.findByTestId("game-result");
    expect(capture(first.container)).toMatchSnapshot("13 check right");
    expect(await copiedShareText(locale)).toMatchSnapshot("13 share text");
    first.unmount();

    const second = render(<TimelineGame locale={locale} puzzle={puzzle} />);
    await screen.findByTestId("game-result");
    expect(capture(second.container)).toMatchSnapshot("14 win restored");
  });

  it.each(["pt-BR", "en"] as const)("renders the give-up confirmation and the defeat the same way in %s", async (locale: Locale) => {
    const l = labels[locale];
    const { container } = render(<TimelineGame locale={locale} puzzle={puzzle} />);
    const giveUp = screen.getByRole("button", { name: l.giveUp });
    giveUp.focus();
    fireEvent.click(giveUp);
    expect(capture(container)).toMatchSnapshot("15 give-up confirmation");

    fireEvent.click(screen.getByRole("button", { name: l.confirmGiveUp }));
    await screen.findByTestId("game-result");
    expect(capture(container)).toMatchSnapshot("16 gave up");
    expect(await copiedShareText(locale)).toMatchSnapshot("16 share text");
  });
});

describe("timeline board callbacks", () => {
  it("reports every move to its callbacks in the same order", () => {
    const calls: unknown[] = [];
    const record = (name: string) => (...args: unknown[]) => calls.push([name, ...args]);
    const { container } = render(
      <TimelineBoard
        events={puzzle.events}
        locale="pt-BR"
        onMoveUp={record("moveUp")}
        onMoveDown={record("moveDown")}
        onReorder={record("reorder")}
        onSubmit={record("submit")}
        onGiveUp={record("giveUp")}
      />,
    );

    fireEvent.click(document.getElementById(`timeline-move-up-${puzzle.events[2]!.id}`)!);
    fireEvent.click(document.getElementById(`timeline-move-down-${puzzle.events[0]!.id}`)!);
    fireEvent.click(document.getElementById(`timeline-move-up-${puzzle.events[0]!.id}`)!);
    // The top card cannot move up.
    fireEvent.click(within(cards()[0]!).getByRole("button", { name: /para cima$/ }));

    mockCardLayout();
    pointerDrag(4, 0, 1);

    pointerDrag(2, 2, 2);
    pointerDrag(1, 2, 3);

    fireEvent.click(screen.getByRole("button", { name: "Verificar ordem" }));
    expect({ calls, order: cardIds(), html: container.innerHTML, focus: describeFocus() }).toMatchSnapshot();
  });

  it("keeps a submitted board inert and renders it the same way", () => {
    const calls: unknown[] = [];
    const record = (name: string) => (...args: unknown[]) => calls.push([name, ...args]);
    const { container } = render(
      <TimelineBoard
        events={puzzle.events}
        locale="en"
        gameStatus="submitted"
        onMoveUp={record("moveUp")}
        onMoveDown={record("moveDown")}
        onReorder={record("reorder")}
        onSubmit={record("submit")}
      />,
    );
    mockCardLayout();
    pointerDrag(3, 1, 4);
    fireEvent.click(document.getElementById(`timeline-move-up-${puzzle.events[2]!.id}`)!);
    expect({ calls, order: cardIds(), html: container.innerHTML }).toMatchSnapshot();
  });
});

describe("timeline card", () => {
  const event = puzzle.events[1]!;

  it.each([
    ["index-based limits at the top", { index: 0, totalEvents: 3 }],
    ["index-based limits at the bottom", { index: 2, totalEvents: 3 }],
    ["explicit limits", { index: 1, totalEvents: 3, canMoveUp: false, canMoveDown: true }],
    ["submitted", { index: 1, totalEvents: 3, gameStatus: "submitted" as const }],
    ["dragging", { index: 1, totalEvents: 3, isDragging: true }],
    ["in English without messages", { index: 1, totalEvents: 3, locale: "en" as const }],
    ["with partial messages", { index: 1, totalEvents: 3, messages: { moveUp: (title: string) => `Subir ${title}` } }],
  ])("renders %s the same way", (_name, props) => {
    const { container } = render(<ul><TimelineCard event={event} {...props} /></ul>);
    expect(container.innerHTML).toMatchSnapshot();
  });

  it("falls back to the Portuguese title, then the entity, and drops an empty description", () => {
    const bare = {
      ...event,
      title: { "pt-BR": "", en: "" },
      description: { "pt-BR": "", en: "" },
    };
    const portuguese = { ...event, title: { "pt-BR": "Só em português", en: "" }, description: { "pt-BR": "Descrição", en: "" } };
    const { container } = render(
      <ul>
        <TimelineCard event={bare} index={0} totalEvents={2} locale="en" />
        <TimelineCard event={portuguese} index={1} totalEvents={2} locale="en" />
      </ul>,
    );
    expect(container.innerHTML).toMatchSnapshot();
  });

  it("forwards pointer and move events with its index until the board is submitted", () => {
    const calls: unknown[] = [];
    const record = (name: string) => (...args: unknown[]) => calls.push([name, ...args.filter((arg) => typeof arg === "number")]);
    const handlers = {
      onMoveUp: record("moveUp"),
      onMoveDown: record("moveDown"),
      onPointerDown: record("pointerDown"),
    };
    const fire = () => {
      const card = screen.getByRole("listitem");
      fireEvent.pointerDown(card);
      fireEvent.click(document.getElementById(`timeline-move-up-${event.id}`)!);
      fireEvent.click(document.getElementById(`timeline-move-down-${event.id}`)!);
    };

    const playing = render(<ul><TimelineCard event={event} index={1} totalEvents={3} {...handlers} /></ul>);
    fire();
    playing.unmount();
    calls.push("submitted");
    render(<ul><TimelineCard event={event} index={1} totalEvents={3} gameStatus="submitted" {...handlers} /></ul>);
    fire();
    expect(calls).toMatchSnapshot();
  });
});
