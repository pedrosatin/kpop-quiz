import { cleanup, fireEvent, render, screen, within } from "@testing-library/preact";
import axe from "axe-core";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TimelinePuzzle } from "../../lib/timeline-types";
import fixture from "../../tests/fixtures/timeline.daily.json";
import releaseFixture from "../../tests/fixtures/timeline-releases.daily.json";
import { TimelineBoard } from "./TimelineBoard";

const puzzle = fixture as unknown as TimelinePuzzle;
const events = puzzle.events;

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

function dragCardByPointer(
  fromIndex: number,
  toIndex: number,
  options: { pointerType?: string; useHandle?: boolean; cancel?: "escape" | "pointercancel"; pointerId?: number } = {},
) {
  const { pointerType = "mouse", useHandle = false, cancel, pointerId = 1 } = options;
  const cards = screen.getAllByRole("listitem");
  const card = cards[fromIndex]!;
  const target = useHandle ? card.querySelector(".timeline-drag-handle")! : card;
  const startY = cardCenterY(fromIndex);
  const endY = cardCenterY(toIndex);
  fireEvent.pointerDown(target, { pointerId, pointerType, button: 0, clientX: 50, clientY: startY });
  fireEvent.pointerMove(window, { pointerId, pointerType, clientX: 50, clientY: startY + 12 });
  fireEvent.pointerMove(window, { pointerId, pointerType, clientX: 50, clientY: endY });
  if (cancel === "escape") {
    fireEvent.keyDown(window, { key: "Escape" });
  } else if (cancel === "pointercancel") {
    fireEvent.pointerCancel(window, { pointerId, pointerType });
  } else {
    fireEvent.pointerUp(window, { pointerId, pointerType, clientX: 50, clientY: endY });
  }
}

function pressKey(target: HTMLElement, key: "Enter" | " ", repeat = false) {
  const code = key === "Enter" ? "Enter" : "Space";
  if (fireEvent.keyDown(target, { key, code, repeat })) {
    fireEvent.click(target);
  }
}

describe("TimelineBoard", () => {
  beforeEach(() => {
    vi.spyOn(performance, "now").mockReturnValue(1000);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders 5 cards with titles and descriptions in PT-BR and EN", () => {
    const { unmount } = render(<TimelineBoard events={events} locale="pt-BR" />);
    const list = screen.getByRole("list");
    expect(list).toBeInTheDocument();
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(5);

    events.forEach((event, i) => {
      expect(within(items[i]!).getByText(String(i + 1))).toBeInTheDocument();
      expect(within(items[i]!).getByText(event.title["pt-BR"])).toBeInTheDocument();
      expect(within(items[i]!).getByText(event.description["pt-BR"])).toBeInTheDocument();
    });

    unmount();
    render(<TimelineBoard events={events} locale="en" />);
    const enItems = screen.getAllByRole("listitem");
    events.forEach((event, i) => {
      expect(within(enItems[i]!).getByText(event.title.en)).toBeInTheDocument();
      expect(within(enItems[i]!).getByText(event.description.en)).toBeInTheDocument();
    });
  });

  it("renders release cards with the release and performer labels, without dates", () => {
    const releaseEvents = (releaseFixture as unknown as TimelinePuzzle).events;
    const { unmount } = render(<TimelineBoard events={releaseEvents} locale="pt-BR" />);
    const items = within(screen.getByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(5);
    releaseEvents.forEach((event, i) => {
      expect(event.event_type).toBe("release");
      expect(within(items[i]!).getByText(event.title["pt-BR"])).toBeInTheDocument();
      expect(within(items[i]!).getByText(event.description["pt-BR"])).toBeInTheDocument();
      expect(within(items[i]!).queryByText(event.display_date["pt-BR"])).not.toBeInTheDocument();
    });
    expect(screen.getByRole("button", { name: `Mover "${releaseEvents[1]!.title["pt-BR"]}" para cima` })).toBeInTheDocument();

    unmount();
    render(<TimelineBoard events={releaseEvents} locale="en" />);
    const enItems = screen.getAllByRole("listitem");
    releaseEvents.forEach((event, i) => {
      expect(within(enItems[i]!).getByText(event.title.en)).toBeInTheDocument();
    });
  });

  it("swaps card with predecessor on Move Up and updates live announcement", () => {
    render(<TimelineBoard events={events} locale="pt-BR" />);
    const cards = screen.getAllByRole("listitem");
    const secondTitle = events[1]!.title["pt-BR"];
    const upBtn = within(cards[1]!).getByRole("button", { name: `Mover "${secondTitle}" para cima` });

    fireEvent.click(upBtn);

    const reordered = screen.getAllByRole("listitem");
    expect(within(reordered[0]!).getByText(secondTitle)).toBeInTheDocument();
    expect(within(reordered[1]!).getByText(events[0]!.title["pt-BR"])).toBeInTheDocument();

    const live = screen.getByRole("status");
    expect(live).toHaveTextContent(`${secondTitle} movido para a posição 1 de 5`);
  });

  it("swaps card with successor on Move Down and updates live announcement", () => {
    render(<TimelineBoard events={events} locale="pt-BR" />);
    const cards = screen.getAllByRole("listitem");
    const secondTitle = events[1]!.title["pt-BR"];
    const downBtn = within(cards[1]!).getByRole("button", { name: `Mover "${secondTitle}" para baixo` });

    fireEvent.click(downBtn);

    const reordered = screen.getAllByRole("listitem");
    expect(within(reordered[2]!).getByText(secondTitle)).toBeInTheDocument();
    expect(within(reordered[1]!).getByText(events[2]!.title["pt-BR"])).toBeInTheDocument();

    const live = screen.getByRole("status");
    expect(live).toHaveTextContent(`${secondTitle} movido para a posição 3 de 5`);
  });

  it("disables Move Up on top card and Move Down on bottom card", () => {
    render(<TimelineBoard events={events} locale="pt-BR" />);
    const cards = screen.getAllByRole("listitem");

    expect(within(cards[0]!).getByRole("button", { name: /para cima/ })).toBeDisabled();
    expect(within(cards[0]!).getByRole("button", { name: /para baixo/ })).toBeEnabled();

    expect(within(cards[4]!).getByRole("button", { name: /para cima/ })).toBeEnabled();
    expect(within(cards[4]!).getByRole("button", { name: /para baixo/ })).toBeDisabled();

    expect(within(cards[2]!).getByRole("button", { name: /para cima/ })).toBeEnabled();
    expect(within(cards[2]!).getByRole("button", { name: /para baixo/ })).toBeEnabled();
  });

  it("restores focus after moving cards up and down and clears lastMoved", () => {
    const { rerender } = render(<TimelineBoard events={events} locale="pt-BR" />);
    const cards = screen.getAllByRole("listitem");

    // Move card 1 up to index 0: focus moves to Move Down button (Move Up is disabled at index 0)
    const card1Up = within(cards[1]!).getByRole("button", { name: /para cima/ });
    fireEvent.click(card1Up);
    const downBtn0 = document.getElementById(`timeline-move-down-${events[1]!.id}`);
    expect(document.activeElement).toBe(downBtn0);

    // Move card at index 0 down to index 1: focus moves to Move Down button
    fireEvent.click(downBtn0!);
    const downBtn1 = document.getElementById(`timeline-move-down-${events[1]!.id}`);
    expect(document.activeElement).toBe(downBtn1);

    // Move card at index 3 down to index 4: focus moves to Move Up button (Move Down is disabled at bottom)
    const card3Down = document.getElementById(`timeline-move-down-${events[3]!.id}`);
    fireEvent.click(card3Down!);
    const upBtn4 = document.getElementById(`timeline-move-up-${events[3]!.id}`);
    expect(document.activeElement).toBe(upBtn4);

    // Move card at index 2 up to index 1: focus moves to Move Up button
    const card2Up = document.getElementById(`timeline-move-up-${events[2]!.id}`);
    fireEvent.click(card2Up!);
    const upBtn1 = document.getElementById(`timeline-move-up-${events[2]!.id}`);
    expect(document.activeElement).toBe(upBtn1);

    // Ensure lastMoved was cleared so rerender or prop updates do not steal focus
    const customButton = document.createElement("button");
    document.body.appendChild(customButton);
    customButton.focus();
    expect(document.activeElement).toBe(customButton);

    rerender(<TimelineBoard events={events} locale="pt-BR" />);
    expect(document.activeElement).toBe(customButton);
    document.body.removeChild(customButton);
  });

  it("invokes onMoveUp, onMoveDown, and onReorder callbacks when reordering", () => {
    const onMoveUp = vi.fn<(index: number) => void>();
    const onMoveDown = vi.fn<(index: number) => void>();
    const onReorder = vi.fn<(fromIndex: number, toIndex: number) => void>();

    render(
      <TimelineBoard
        events={events}
        locale="pt-BR"
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
        onReorder={onReorder}
      />
    );

    const cards = screen.getAllByRole("listitem");
    const upBtn = within(cards[2]!).getByRole("button", { name: /para cima/ });
    fireEvent.click(upBtn);

    expect(onMoveUp).toHaveBeenCalledWith(2);
    expect(onReorder).toHaveBeenCalledWith(2, 1);

    const downBtn = within(screen.getAllByRole("listitem")[1]!).getByRole("button", { name: /para baixo/ });
    fireEvent.click(downBtn);

    expect(onMoveDown).toHaveBeenCalledWith(1);
    expect(onReorder).toHaveBeenCalledWith(1, 2);

    mockCardLayout();
    dragCardByPointer(4, 0);

    expect(onReorder).toHaveBeenCalledWith(4, 0);
  });

  it("pointer drag reorders items and updates live announcement", () => {
    render(<TimelineBoard events={events} locale="pt-BR" />);
    mockCardLayout();
    const draggedTitle = events[3]!.title["pt-BR"];

    dragCardByPointer(3, 1);

    const reordered = screen.getAllByRole("listitem");
    expect(within(reordered[1]!).getByText(draggedTitle)).toBeInTheDocument();

    const live = screen.getByRole("status");
    expect(live).toHaveTextContent(`${draggedTitle} movido para a posição 2 de 5`);
  });

  it("starts touch drag only from the handle, ignores multi-touch, and cancels on Escape or pointercancel", () => {
    const onReorder = vi.fn<(fromIndex: number, toIndex: number) => void>();
    const { container } = render(<TimelineBoard events={events} locale="pt-BR" onReorder={onReorder} />);
    mockCardLayout();
    const board = container.querySelector(".timeline-board-wrapper")!;

    dragCardByPointer(0, 3, { pointerType: "touch", useHandle: false });
    expect(onReorder).not.toHaveBeenCalled();
    expect(board).not.toHaveClass("is-dragging");

    const handle0 = screen.getAllByRole("listitem")[0]!.querySelector(".timeline-drag-handle")!;
    fireEvent.pointerDown(handle0, { pointerId: 10, pointerType: "touch", button: 0, clientX: 30, clientY: cardCenterY(0) });
    fireEvent.pointerMove(window, { pointerId: 10, pointerType: "touch", clientX: 30, clientY: cardCenterY(0) + 12 });
    expect(board).toHaveClass("is-dragging");
    fireEvent.pointerDown(screen.getAllByRole("listitem")[2]!.querySelector(".timeline-drag-handle")!, {
      pointerId: 11,
      pointerType: "touch",
      button: 0,
      clientX: 30,
      clientY: cardCenterY(2),
    });
    fireEvent.pointerMove(window, { pointerId: 11, pointerType: "touch", clientX: 30, clientY: cardCenterY(4) });
    fireEvent.pointerUp(window, { pointerId: 11, pointerType: "touch", clientX: 30, clientY: cardCenterY(4) });
    expect(board).toHaveClass("is-dragging");

    fireEvent.pointerMove(window, { pointerId: 10, pointerType: "touch", clientX: 30, clientY: cardCenterY(3) });
    fireEvent.pointerUp(window, { pointerId: 10, pointerType: "touch", clientX: 30, clientY: cardCenterY(3) });
    expect(onReorder).toHaveBeenCalledWith(0, 3);
    expect(board).not.toHaveClass("is-dragging");

    onReorder.mockClear();
    dragCardByPointer(0, 3, { pointerType: "touch", useHandle: true, cancel: "escape" });
    expect(onReorder).not.toHaveBeenCalled();

    dragCardByPointer(0, 3, { pointerType: "touch", useHandle: true, cancel: "pointercancel" });
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("does not re-render the board on pointermove and commits once on pointerup", () => {
    let cardRenders = 0;
    const onReorder = vi.fn<(fromIndex: number, toIndex: number) => void>();
    const { container } = render(
      <TimelineBoard
        events={events}
        locale="pt-BR"
        onReorder={onReorder}
        messages={{
          moveUp: (title: string) => {
            cardRenders += 1;
            return `Mover "${title}" para cima`;
          },
        }}
      />,
    );
    mockCardLayout();
    const initialCardRenders = cardRenders;
    const list = container.querySelector(".timeline-board-list")!;
    const card0 = list.children[0] as HTMLElement;
    const handle0 = card0.querySelector(".timeline-drag-handle")!;
    const startY = cardCenterY(0);

    fireEvent.pointerDown(handle0, { pointerId: 7, pointerType: "touch", button: 0, clientX: 30, clientY: startY });
    for (let step = 1; step <= 20; step++) {
      fireEvent.pointerMove(window, { pointerId: 7, pointerType: "touch", clientX: 30, clientY: startY + step * 12 });
    }
    expect(cardRenders).toBe(initialCardRenders);
    expect(card0.style.transform).toBe("translateY(240px)");
    expect((list.children[1] as HTMLElement).style.transform).toContain("translateY");

    fireEvent.pointerUp(window, { pointerId: 7, pointerType: "touch", clientX: 30, clientY: startY + 240 });
    expect(onReorder).toHaveBeenCalledTimes(1);
    expect(cardRenders).toBe(initialCardRenders + events.length);
  });

  it.each([
    { release: "drop", reduced: false, settleY: 12 },
    { release: "escape", reduced: false, settleY: 188 },
    { release: "pointercancel", reduced: false, settleY: 188 },
    { release: "drop", reduced: true, settleY: null },
  ] as const)("settles a touch drag on $release with reduced motion set to $reduced", ({ release, reduced, settleY }) => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query === "(prefers-reduced-motion: reduce)" }));
    const onReorder = vi.fn<(fromIndex: number, toIndex: number) => void>();
    render(
      <>
        <style>{":root { --duration-ui: 200ms; --ease-in-out: ease-in-out; --ease-out: ease-out; }"}</style>
        <TimelineBoard events={events} locale="pt-BR" onReorder={onReorder} />
      </>,
    );
    mockCardLayout();
    const [card, neighbor] = screen.getAllByRole("listitem");
    const settle = vi.fn<Element["animate"]>();
    const slide = vi.fn<Element["animate"]>();
    card!.animate = settle;
    neighbor!.animate = slide;
    const handle = card!.querySelector(".timeline-drag-handle")!;
    const start = { pointerId: 1, pointerType: "touch", clientX: 30, clientY: cardCenterY(0) };
    const end = { ...start, clientY: cardCenterY(2) + 12 };

    fireEvent.pointerDown(handle, start);
    fireEvent.pointerMove(window, end);

    expect(card!.style.transform).toBe("translateY(188px)");
    expect(neighbor!.style.transform).toBe("translateY(-88px)");
    expect(slide).toHaveBeenCalledTimes(reduced ? 0 : 1);

    const keyCancelled = release === "escape" ? fireEvent.keyDown(window, { key: "Escape" }) : null;
    if (release === "pointercancel") {
      fireEvent.pointerCancel(window, end);
    } else if (release === "drop") {
      fireEvent.pointerUp(window, end);
    }
    expect(keyCancelled).toBe(release === "escape" ? false : null);

    expect(card!.style.transform).toBe("");
    expect(neighbor!.style.transform).toBe("");
    const expectedSettleCalls =
      settleY === null
        ? []
        : [[[{ transform: `translateY(${settleY}px)` }, { transform: "none" }], { id: "timeline-card-settle", duration: 200, easing: "ease-out" }]];
    expect(settle.mock.calls).toEqual(expectedSettleCalls);
    expect(onReorder.mock.calls).toEqual(release === "drop" ? [[0, 2]] : []);
    expect(screen.getAllByRole("listitem")[release === "drop" ? 2 : 0]).toBe(card);
  });

  it("catches a card mid-settle from its visual position and ignores secondary mouse clicks", () => {
    const onReorder = vi.fn<(fromIndex: number, toIndex: number) => void>();
    const { container } = render(<TimelineBoard events={events} locale="pt-BR" onReorder={onReorder} />);
    mockCardLayout();
    const board = container.querySelector(".timeline-board-wrapper")!;
    const card0 = screen.getAllByRole("listitem")[0]!;

    // Secondary mouse button does not start drag
    fireEvent.pointerDown(card0, { pointerId: 1, pointerType: "mouse", button: 2, clientX: 50, clientY: cardCenterY(0) });
    fireEvent.pointerMove(window, { pointerId: 1, pointerType: "mouse", clientX: 50, clientY: cardCenterY(2) });
    expect(board).not.toHaveClass("is-dragging");
    fireEvent.pointerUp(window, { pointerId: 1, pointerType: "mouse", clientX: 50, clientY: cardCenterY(2) });
    expect(onReorder).not.toHaveBeenCalled();

    // Active settle animation is cancelled and its visual offset is preserved on pointerdown
    const cancel = vi.fn<() => void>();
    card0.style.transform = "translateY(40px)";
    Object.defineProperty(card0, "getAnimations", {
      value: () => [{ id: "timeline-card-settle", playState: "running", cancel }],
      configurable: true,
    });

    fireEvent.pointerDown(card0, { pointerId: 2, pointerType: "mouse", button: 0, clientX: 50, clientY: cardCenterY(0) });
    expect(cancel).toHaveBeenCalled();
    expect(board).toHaveClass("is-dragging");
    expect(card0.style.transform).toBe("translateY(40px)");

    fireEvent.pointerUp(window, { pointerId: 2, pointerType: "mouse", clientX: 50, clientY: cardCenterY(0) });
    expect(board).not.toHaveClass("is-dragging");
    expect(card0.style.transform).toBe("");
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("cancels an active drag if the board becomes submitted mid-drag", () => {
    const onReorder = vi.fn<(fromIndex: number, toIndex: number) => void>();
    const { container, rerender } = render(<TimelineBoard events={events} locale="pt-BR" onReorder={onReorder} />);
    mockCardLayout();
    const board = container.querySelector(".timeline-board-wrapper")!;
    const card0 = screen.getAllByRole("listitem")[0]!;

    fireEvent.pointerDown(card0, { pointerId: 3, pointerType: "mouse", button: 0, clientX: 50, clientY: cardCenterY(0) });
    fireEvent.pointerMove(window, { pointerId: 3, pointerType: "mouse", clientX: 50, clientY: cardCenterY(2) });
    expect(board).toHaveClass("is-dragging");

    rerender(<TimelineBoard events={events} locale="pt-BR" gameStatus="submitted" onReorder={onReorder} />);
    expect(board).not.toHaveClass("is-dragging");
    expect(card0.style.transform).toBe("");
    expect(onReorder).not.toHaveBeenCalled();
  });

  it("brings the moved card into view only after a move, where a drop keeps focus and a button move focuses its button", () => {
    const scrollIntoView = vi.fn<Element["scrollIntoView"]>();
    Element.prototype.scrollIntoView = scrollIntoView;
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    try {
      render(<TimelineBoard events={events} locale="pt-BR" onSubmit={vi.fn<() => void>()} onGiveUp={vi.fn<() => void>()} />);
      mockCardLayout();
      const draggedTitle = events[0]!.title["pt-BR"];

      // A cancelled drag moves nothing, so nothing scrolls.
      dragCardByPointer(0, 3, { cancel: "escape" });
      expect(scrollIntoView).not.toHaveBeenCalled();

      const focusBefore = document.activeElement;
      dragCardByPointer(0, 3);
      expect(scrollIntoView).toHaveBeenCalledTimes(1);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
      const scrolled = scrollIntoView.mock.contexts[0] as HTMLElement;
      expect(scrolled).toBe(screen.getAllByRole("listitem")[3]);
      expect(within(scrolled).getByText(draggedTitle)).toBeInTheDocument();
      expect(document.activeElement).toBe(focusBefore);

      // A button move brings the card into view too, and focus lands on its button.
      pressKey(screen.getByRole("button", { name: `Mover "${draggedTitle}" para baixo` }), "Enter");
      expect(scrollIntoView).toHaveBeenCalledTimes(2);
      expect(scrollIntoView).toHaveBeenLastCalledWith({ block: "nearest" });
      expect(scrollIntoView.mock.contexts[1]).toBe(screen.getAllByRole("listitem")[4]);
      const upButton = document.getElementById(`timeline-move-up-${events[0]!.id}`);
      expect(document.activeElement).toBe(upButton);
      // The card scrolls into view before its button takes focus, so the
      // browser's focus scroll finds the button already in view.
      const focusCall = focus.mock.contexts.lastIndexOf(upButton!);
      expect(focusCall).not.toBe(-1);
      expect(scrollIntoView.mock.invocationCallOrder[1]).toBeLessThan(focus.mock.invocationCallOrder[focusCall]!);
    } finally {
      focus.mockRestore();
      delete (Element.prototype as Partial<Element>).scrollIntoView;
    }
  });

  it("marks the board while a card is dragged and clears it on drop and on a cancelled drag", () => {
    const { container } = render(<TimelineBoard events={events} locale="pt-BR" onSubmit={vi.fn<() => void>()} onGiveUp={vi.fn<() => void>()} />);
    mockCardLayout();
    const board = container.querySelector(".timeline-board-wrapper")!;
    const controls = container.querySelector(".timeline-controls")!;
    const controlsHtml = controls.outerHTML;
    const expectBarAsBefore = () => {
      expect(board).not.toHaveClass("is-dragging");
      expect(container.querySelector(".timeline-controls")!.outerHTML).toBe(controlsHtml);
      expect(screen.getByRole("button", { name: "Verificar ordem" })).toBeEnabled();
    };
    expectBarAsBefore();

    // Cancelled: dragend with no drop, as when the mouse is released off the board or Escape is pressed.
    fireEvent.pointerDown(screen.getAllByRole("listitem")[0]!, { pointerId: 1, pointerType: "mouse", button: 0, clientX: 50, clientY: cardCenterY(0) });
    fireEvent.pointerMove(window, { pointerId: 1, pointerType: "mouse", clientX: 50, clientY: cardCenterY(0) + 12 });
    expect(board).toHaveClass("is-dragging");
    // Only the class on the board changes; the bar keeps its markup, roles and labels.
    expect(container.querySelector(".timeline-controls")!.outerHTML).toBe(controlsHtml);
    fireEvent.keyDown(window, { key: "Escape" });
    expectBarAsBefore();

    fireEvent.pointerDown(screen.getAllByRole("listitem")[0]!, { pointerId: 2, pointerType: "mouse", button: 0, clientX: 50, clientY: cardCenterY(0) });
    fireEvent.pointerMove(window, { pointerId: 2, pointerType: "mouse", clientX: 50, clientY: cardCenterY(2) });
    expect(board).toHaveClass("is-dragging");
    fireEvent.pointerUp(window, { pointerId: 2, pointerType: "mouse", clientX: 50, clientY: cardCenterY(2) });
    expectBarAsBefore();
  });

  it("disables submit button and locks duplicate clicks on submit", () => {
    const onSubmit = vi.fn<() => void>();
    render(<TimelineBoard events={events} locale="pt-BR" onSubmit={onSubmit} />);
    const submitBtn = screen.getByRole("button", { name: "Verificar ordem" });
    expect(submitBtn).toBeEnabled();

    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(submitBtn).toBeDisabled();

    vi.spyOn(performance, "now").mockReturnValue(1100);
    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);

    vi.spyOn(performance, "now").mockReturnValue(1500);
    fireEvent.click(submitBtn);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("accepts a first submit made right after navigation", () => {
    vi.spyOn(performance, "now").mockReturnValue(150);
    const onSubmit = vi.fn<() => void>();
    render(<TimelineBoard events={events} locale="pt-BR" onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: "Verificar ordem" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("disables reorder buttons and drag handles when gameStatus is submitted", () => {
    const onReorder = vi.fn<(fromIndex: number, toIndex: number) => void>();
    render(<TimelineBoard events={events} locale="pt-BR" gameStatus="submitted" onSubmit={vi.fn<() => void>()} onReorder={onReorder} />);
    mockCardLayout();
    screen.getAllByRole("listitem").forEach((card) => {
      expect(card).not.toHaveAttribute("draggable");
      expect(within(card).getByRole("button", { name: /para cima/ })).toBeDisabled();
      expect(within(card).getByRole("button", { name: /para baixo/ })).toBeDisabled();
      const handle = card.querySelector(".timeline-drag-handle");
      expect(handle).not.toHaveAttribute("aria-disabled");
      expect(handle).toHaveClass("is-disabled");
      expect(handle).toHaveAttribute("aria-hidden", "true");
    });
    dragCardByPointer(0, 3);
    expect(onReorder).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Verificar ordem" })).toBeDisabled();
  });

  it("activates reorder and submit buttons with Enter and Space", () => {
    const onSubmit = vi.fn<() => void>();
    render(<TimelineBoard events={events} locale="pt-BR" onSubmit={onSubmit} />);
    const cards = screen.getAllByRole("listitem");

    const upBtn = within(cards[1]!).getByRole("button", { name: /para cima/ });
    upBtn.focus();
    expect(document.activeElement).toBe(upBtn);

    // Held key / repeat is prevented
    expect(fireEvent.keyDown(upBtn, { key: "Enter", repeat: true })).toBe(false);

    pressKey(upBtn, "Enter");
    expect(within(screen.getAllByRole("listitem")[0]!).getByText(events[1]!.title["pt-BR"])).toBeInTheDocument();

    const downBtn = within(screen.getAllByRole("listitem")[0]!).getByRole("button", { name: /para baixo/ });
    downBtn.focus();
    expect(fireEvent.keyDown(downBtn, { key: " ", repeat: true })).toBe(false);

    pressKey(downBtn, " ");
    expect(within(screen.getAllByRole("listitem")[1]!).getByText(events[1]!.title["pt-BR"])).toBeInTheDocument();

    const submitBtn = screen.getByRole("button", { name: "Verificar ordem" });
    submitBtn.focus();
    expect(fireEvent.keyDown(submitBtn, { key: "Enter", repeat: true })).toBe(false);

    pressKey(submitBtn, "Enter");
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("has no axe accessibility violations", async () => {
    const { container } = render(
      <TimelineBoard events={events} locale="pt-BR" onSubmit={vi.fn<() => void>()} />
    );
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });
});
