import { test, expect } from "./fixtures/consent";
import { ConnectionsPage } from "./pages/connections.page";
import { TimelinePage } from "./pages/timeline.page";

test.describe("touch hover", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("a timeline down button has its resting background after a tap", async ({ page, baseURL }) => {
    await new TimelinePage(page, baseURL!).open();
    const board = page.getByTestId("game-board");
    const firstCard = board.getByTestId(/^timeline-card-/).first();
    const card = board.getByTestId((await firstCard.getAttribute("data-testid"))!);
    const down = card.getByRole("button", { name: /Mover .* para baixo/ });
    const restingBackground = await down.evaluate((button) => getComputedStyle(button).backgroundColor);

    await down.tap();

    await expect(card).toHaveAttribute("data-index", "1");
    await expect(down).toHaveCSS("background-color", restingBackground);
  });
});

test.describe("mouse hover", () => {
  test.use({ hasTouch: false, isMobile: false, viewport: { width: 1280, height: 800 } });

  test("hovering a connections tile changes its background", async ({ page, baseURL }) => {
    await new ConnectionsPage(page, baseURL!).open();
    const tile = page.getByTestId("game-board").locator(".connections-tile").first();
    const restingBackground = await tile.evaluate((button) => getComputedStyle(button).backgroundColor);

    await tile.hover();

    await expect(tile).not.toHaveCSS("background-color", restingBackground);
  });
});
