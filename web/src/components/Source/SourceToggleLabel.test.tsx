import { render, screen } from "@testing-library/preact";
import { describe, expect, it } from "vitest";
import { SourceToggleLabel } from "./SourceToggleLabel";

function Toggle({ open }: { open: boolean }) {
  return (
    <button type="button" aria-expanded={open}>
      <SourceToggleLabel open={open} show="Ver fonte" hide="Ocultar fonte" />
    </button>
  );
}

describe("SourceToggleLabel", () => {
  it("keeps both labels in the button and names it by the visible one", () => {
    const view = render(<Toggle open={false} />);
    const button = screen.getByRole("button", { name: "Ver fonte" });
    expect(button.querySelectorAll(".label-stack > span")).toHaveLength(2);
    expect(screen.getByText("Ocultar fonte")).toHaveAttribute("aria-hidden", "true");

    view.rerender(<Toggle open />);
    expect(screen.getByRole("button", { name: "Ocultar fonte" })).toBe(button);
    expect(screen.getByText("Ver fonte")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByText("Ocultar fonte")).not.toHaveAttribute("aria-hidden");
  });
});
