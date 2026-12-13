import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import type { StatsTabId } from "./StatsModal";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StatsTabs, revealSelectedTab } from "./StatsTabs";

describe("StatsTabs component", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders all 11 tabs correctly", () => {
    render(<StatsTabs activeTab="overall" onSelect={vi.fn<(tab: StatsTabId) => void>()} locale="en" />);

    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(11);

    const expectedLabels = [
      "Overall",
      "Quiz",
      "Grid",
      "Connections",
      "Name Guess",
      "Word search",
      "Timeline",
      "Map",
      "Code",
      "Crossword",
      "Strands",
    ];

    expectedLabels.forEach((label, index) => {
      expect(tabs[index]).toHaveTextContent(label);
    });
  });

  it("marks the active tab correctly and sets tabIndex appropriately", () => {
    render(<StatsTabs activeTab="overall" onSelect={vi.fn<(tab: StatsTabId) => void>()} locale="en" />);

    const overallTab = screen.getByRole("tab", { name: "Overall" });
    const quizTab = screen.getByRole("tab", { name: "Quiz" });

    // Active tab
    expect(overallTab).toHaveAttribute("aria-selected", "true");
    expect(overallTab).toHaveClass("is-active");
    expect(overallTab).toHaveAttribute("tabindex", "0");

    // Inactive tab
    expect(quizTab).toHaveAttribute("aria-selected", "false");
    expect(quizTab).not.toHaveClass("is-active");
    expect(quizTab).toHaveAttribute("tabindex", "-1");
  });

  it("calls onSelect with the correct id when a tab is clicked", () => {
    const onSelectMock = vi.fn<(tab: StatsTabId) => void>();
    render(<StatsTabs activeTab="overall" onSelect={onSelectMock} locale="en" />);

    const gridTab = screen.getByRole("tab", { name: "Grid" });
    fireEvent.click(gridTab);

    expect(onSelectMock).toHaveBeenCalledTimes(1);
    expect(onSelectMock).toHaveBeenCalledWith("grid");
  });

  describe("revealSelectedTab", () => {
    function listWithSelected(tabLeft: number, tabRight: number) {
      const list = document.createElement("div");
      const tab = document.createElement("button");
      tab.setAttribute("aria-selected", "true");
      list.append(tab);
      list.getBoundingClientRect = () => ({ left: 0, right: 300 }) as DOMRect;
      tab.getBoundingClientRect = () => ({ left: tabLeft, right: tabRight }) as DOMRect;
      list.scrollLeft = 50;
      return list;
    }

    it("scrolls right to show a tab past the right edge", () => {
      const list = listWithSelected(320, 420);
      revealSelectedTab(list);
      expect(list.scrollLeft).toBe(170);
    });

    it("keeps the selected tab clear of the faded edges", () => {
      const style = vi.spyOn(window, "getComputedStyle").mockReturnValue({ scrollPaddingInlineStart: "16px" } as CSSStyleDeclaration);
      const list = listWithSelected(320, 420);
      revealSelectedTab(list);
      expect(list.scrollLeft).toBe(186);

      const before = listWithSelected(-30, 40);
      revealSelectedTab(before);
      expect(before.scrollLeft).toBe(4);
      style.mockRestore();
    });

    it("scrolls left to show a tab before the left edge", () => {
      const list = listWithSelected(-30, 40);
      revealSelectedTab(list);
      expect(list.scrollLeft).toBe(20);
    });

    it("scrolls by layout pixels while the window is still scaled", () => {
      const list = listWithSelected(0, 0);
      Object.defineProperty(list, "offsetWidth", { value: 300 });
      list.getBoundingClientRect = () => ({ left: 6, right: 294 }) as DOMRect;
      list.querySelector("button")!.getBoundingClientRect = () => ({ left: 342, right: 390 }) as DOMRect;
      revealSelectedTab(list);
      expect(list.scrollLeft).toBe(150);
    });

    it("leaves a visible tab alone", () => {
      const list = listWithSelected(100, 200);
      revealSelectedTab(list);
      expect(list.scrollLeft).toBe(50);
    });

    it("does nothing without a selected tab", () => {
      const list = document.createElement("div");
      expect(() => revealSelectedTab(list)).not.toThrow();
    });
  });
});
