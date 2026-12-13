import { cleanup, fireEvent, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StatsNavTrigger } from "./StatsNavTrigger";
import { getMessages } from "../../i18n/catalog";
import { act } from "preact/test-utils";

// Mock the StatsModal since we only want to test the trigger's logic
vi.mock("./StatsModal", () => {
  return {
    StatsModal: vi.fn<typeof import("./StatsModal").StatsModal>(({ isOpen, initialTab, onClose, returnFocusRef }) => {
      if (!isOpen) return null;
      return (
        <div data-testid="mock-stats-modal">
          <span data-testid="mock-initial-tab">{initialTab}</span>
          <span data-testid="mock-return-focus">{returnFocusRef?.current?.id ?? "none"}</span>
          <button type="button" data-testid="mock-close-btn" onClick={onClose}>Close</button>
        </div>
      );
    })
  };
});

describe("StatsNavTrigger", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders the trigger button correctly", () => {
    // using "en" locale based on the catalog
    const messages = getMessages("en");
    render(<StatsNavTrigger locale="en" />);

    const button = screen.getByRole("button", { name: messages.statsOpenButton });
    expect(button).toBeInTheDocument();
    expect(button).toHaveAttribute("id", "stats-open-nav-btn");

    expect(screen.getByText(messages.statsNavLabel)).toBeInTheDocument();
  });

  it("opens the modal with 'overall' tab when clicked", () => {
    const messages = getMessages("en");
    render(<StatsNavTrigger locale="en" />);

    const button = screen.getByRole("button", { name: messages.statsOpenButton });
    fireEvent.click(button);

    expect(screen.getByTestId("mock-stats-modal")).toBeInTheDocument();
    expect(screen.getByTestId("mock-initial-tab")).toHaveTextContent("overall");
  });

  it("opens the modal with 'overall' tab when kpop:open-stats event is dispatched without a specific tab", async () => {
    render(<StatsNavTrigger locale="en" />);

    expect(screen.queryByTestId("mock-stats-modal")).not.toBeInTheDocument();

    await act(() => {
        const event = new CustomEvent("kpop:open-stats");
        window.dispatchEvent(event);
    });

    expect(screen.getByTestId("mock-stats-modal")).toBeInTheDocument();
    expect(screen.getByTestId("mock-initial-tab")).toHaveTextContent("overall");
  });

  it("opens the modal with specific tab when kpop:open-stats event is dispatched with a detail tab", async () => {
    render(<StatsNavTrigger locale="en" />);

    expect(screen.queryByTestId("mock-stats-modal")).not.toBeInTheDocument();

    await act(() => {
        const event = new CustomEvent("kpop:open-stats", {
        detail: { tab: "name-guess" }
        });
        window.dispatchEvent(event);
    });

    expect(screen.getByTestId("mock-stats-modal")).toBeInTheDocument();
    expect(screen.getByTestId("mock-initial-tab")).toHaveTextContent("name-guess");
  });

  it("closes the modal when onClose is called", async () => {
    render(<StatsNavTrigger locale="en" />);

    await act(() => {
        // Open the modal first
        const event = new CustomEvent("kpop:open-stats");
        window.dispatchEvent(event);
    });

    expect(screen.getByTestId("mock-stats-modal")).toBeInTheDocument();

    // Click the mocked close button
    const closeBtn = screen.getByTestId("mock-close-btn");
    fireEvent.click(closeBtn);

    expect(screen.queryByTestId("mock-stats-modal")).not.toBeInTheDocument();
  });

  it("removes event listener on unmount", () => {
    const { unmount } = render(<StatsNavTrigger locale="en" />);

    // Spy on add/remove event listener
    const removeSpy = vi.spyOn(window, "removeEventListener");

    unmount();

    expect(removeSpy).toHaveBeenCalledWith("kpop:open-stats", expect.any(Function));
  });

  it("opens on the tab of the page's game", () => {
    const messages = getMessages("pt-BR");
    render(<StatsNavTrigger locale="pt-BR" game="connections" />);

    fireEvent.click(screen.getByRole("button", { name: messages.statsOpenButton }));

    expect(screen.getByTestId("mock-initial-tab")).toHaveTextContent("connections");
  });

  it("opens an event without a tab on the page's game too", async () => {
    render(<StatsNavTrigger locale="en" game="word-search" />);

    await act(() => {
      window.dispatchEvent(new CustomEvent("kpop:open-stats"));
    });

    expect(screen.getByTestId("mock-initial-tab")).toHaveTextContent("word-search");
  });

  it("hands its button to the window as the focus target on close", async () => {
    const messages = getMessages("en");
    render(<StatsNavTrigger locale="en" game="quiz" />);

    fireEvent.click(screen.getByRole("button", { name: messages.statsOpenButton }));
    expect(screen.getByTestId("mock-return-focus")).toHaveTextContent("stats-open-nav-btn");
    fireEvent.click(screen.getByTestId("mock-close-btn"));

    // An event opening keeps the default: the element focused before.
    await act(() => {
      window.dispatchEvent(new CustomEvent("kpop:open-stats"));
    });
    expect(screen.getByTestId("mock-return-focus")).toHaveTextContent("none");
  });
});
