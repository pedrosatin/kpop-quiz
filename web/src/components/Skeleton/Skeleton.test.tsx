import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { SkeletonBar, SkeletonBars, SkeletonRegion } from "./Skeleton";

afterEach(cleanup);

describe("SkeletonRegion", () => {
  it("announces loading once and hides the bars from the accessibility tree", () => {
    render(
      <SkeletonRegion label="Carregando o jogo...">
        <SkeletonBars count={3} class="demo-bar" />
      </SkeletonRegion>,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Carregando o jogo...");
    expect(document.querySelectorAll(".skeleton-bar")).toHaveLength(3);
    expect(document.querySelector(".skeleton-shape")).toHaveAttribute("aria-hidden", "true");
    expect(document.querySelector(".skeleton-sheen")).toHaveAttribute("aria-hidden", "true");
  });

  it("renders a single bar when asked", () => {
    const { container } = render(<SkeletonBar class="solo" />);
    expect(container.querySelector(".skeleton-bar.solo")).toBeTruthy();
  });
});
