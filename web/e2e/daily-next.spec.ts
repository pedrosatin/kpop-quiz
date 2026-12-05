import { test, expect } from "./fixtures/consent";
import { FIXED_REFERENCE_DATE, serveFixedGrid } from "./helpers/fixed-daily";
import { installGuardClock } from "./helpers/guard-clock";
import { ConnectionsPage } from "./pages/connections.page";

// The end of a daily game: the countdown to the next challenge, the next
// game not finished today, and a ✓ on the finished game's tab.
for (const viewport of [{ width: 1280, height: 800 }, { width: 360, height: 800 }]) {
  test(`connections ends with the countdown and the next game (${viewport.width}px)`, async ({ page, baseURL }) => {
    test.setTimeout(90_000);
    await installGuardClock(page);
    await page.setViewportSize(viewport);
    const connections = new ConnectionsPage(page, baseURL!);
    await connections.open();
    await connections.loseWithWrongGuesses();
    await connections.expectResult();

    const result = page.getByTestId("game-result");
    await expect(result.getByRole("button", { name: "Jogar novamente" })).toHaveCount(0);
    const countdown = result.getByText(/^Novo desafio em \d{2}:\d{2}:\d{2}$/);
    await expect(countdown).toHaveAttribute("aria-live", "off");
    const shown = await countdown.textContent();
    await expect(countdown).not.toHaveText(shown!, { timeout: 3_000 });

    const next = result.getByRole("link", { name: "Próximo: Quiz" });
    await expect(next).toBeVisible();
    await expect(next).toHaveAttribute("href", /\/pt-br\/\?theme=daily$/);
    await expect(page.getByTestId("games-menu-button")).toHaveAccessibleName("Jogos de hoje, 1 de 10 feitos");
    await page.getByTestId("games-menu-button").click();
    const panel = page.getByRole("dialog", { name: "Jogos de hoje" });
    await expect(panel.getByRole("navigation", { name: "Jogos de K-pop" }).getByRole("link", { name: /^Conexões,\s?Feito hoje$/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(panel).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);

    await next.click();
    await expect(page).toHaveURL(/\/pt-br\/\?theme=daily$/);
    await expect(page.getByTestId("hub-game-connections")).toHaveAccessibleName(/^Conexões,\s?Feito hoje$/);
  });
}

test("the countdown keeps its width and one line on a 360px phone", async ({ page, baseURL }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await serveFixedGrid(page, { instant: new Date(`${FIXED_REFERENCE_DATE}T15:48:45.000Z`) });
  await page.goto(`${baseURL}/pt-br/grid/`);
  await page.getByTestId("game-board").getByRole("button", { name: "Desistir", exact: true }).click();
  await page.getByRole("button", { name: "Sim, desistir" }).click();
  const countdown = page.getByTestId("game-result").getByText(/^Novo desafio em 11:1\d:\d{2}$/);
  await expect(countdown).toBeVisible();
  await page.evaluate(() => document.fonts.ready);

  const sizes = new Set<string>();
  for (let tick = 0; tick < 12; tick++) {
    const shown = await countdown.textContent();
    await page.clock.fastForward(1000);
    await expect(countdown).not.toHaveText(shown!);
    const size = await countdown.evaluate((el) => {
      const meta = el.closest(".daily-next-meta")!;
      const box = el.getBoundingClientRect();
      return {
        width: box.width.toFixed(1),
        lines: Math.round(box.height / parseFloat(getComputedStyle(el).lineHeight)),
        meta: meta.getBoundingClientRect().height.toFixed(1),
      };
    });
    expect(size.lines, "the countdown stays on one line").toBe(1);
    sizes.add(`${size.width} ${size.meta}`);
  }
  expect([...sizes], "neither the countdown nor its row change size from one second to the next").toHaveLength(1);
});

