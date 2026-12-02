import { test, expect } from "./fixtures/consent";
import { QuizPage } from "./pages/quiz.page";
import { ConnectionsPage } from "./pages/connections.page";
import { NEXT_GUARD_MS } from "../src/components/Quiz/AnswerFeedback";
import { SUBMIT_GUARD_MS } from "../src/components/Connections/ConnectionsGameContent";
import { crossGuard } from "./helpers/guard-clock";
import { visibleLabels } from "./helpers/visible-names";
import { fixedConnections, fixedGrid } from "./helpers/fixed-daily";
import { GridPage } from "./pages/grid.page";

async function animationSnapshot(locator: import("@playwright/test").Locator) {
  return locator.evaluate((el) => {
    const style = getComputedStyle(el);
    const raw = style.animationDuration;
    const first = raw.split(",")[0]?.trim() ?? raw;
    let durationMs = Number.NaN;
    if (first.endsWith("ms")) durationMs = Number.parseFloat(first);
    else if (first.endsWith("s")) durationMs = Number.parseFloat(first) * 1000;
    return {
      animationName: style.animationName,
      durationMs,
    };
  });
}

/**
 * Boundary checks for feel feedback: observable state on the game bars,
 * motion opt-in via data-feedback, and collapsed duration under
 * prefers-reduced-motion. No golden frames.
 */
test.describe("feel feedback", () => {
  test.describe.configure({ timeout: 60_000 });

  test("answer bar exposes data-feedback after submit", async ({ page, baseURL }) => {
    expect(baseURL).toBeTruthy();
    const quiz = new QuizPage(page, baseURL!);
    await quiz.open();
    await quiz.start();

    const board = page.getByTestId("game-board");
    await board.locator("label.option").first().click();
    await board.getByRole("button", { name: "Responder" }).click();

    const bar = board.locator(".game-actions[data-feedback]");
    await expect(bar).toBeVisible();
    const kind = await bar.getAttribute("data-feedback");
    expect(kind === "correct" || kind === "incorrect").toBe(true);
    await expect(bar.locator(".feedback-mark")).toBeVisible();
    await expect(bar.locator(".game-actions-title")).toBeVisible();
  });

  test("Quiz title animates; buttons do not; reduced motion collapses duration", async ({
    page,
    baseURL,
  }) => {
    expect(baseURL).toBeTruthy();

    const quiz = new QuizPage(page, baseURL!);
    await quiz.open();
    await quiz.start();

    const board = page.getByTestId("game-board");
    await board.locator("label.option").first().click();
    await board.getByRole("button", { name: "Responder" }).click();

    const bar = board.locator(".game-actions[data-feedback]");
    await expect(bar).toBeVisible();
    const kind = await bar.getAttribute("data-feedback");
    expect(kind === "correct" || kind === "incorrect").toBe(true);
    const expectedName = kind === "correct" ? "feedback-correct" : "feedback-incorrect";

    const title = bar.locator(".game-actions-title");
    await expect(title).toBeVisible();
    const withMotion = await animationSnapshot(title);
    expect(withMotion.animationName).toBe(expectedName);
    expect(withMotion.durationMs).toBe(180);

    const buttonAnim = await bar.locator(".btn").first().evaluate((el) => getComputedStyle(el).animationName);
    expect(buttonAnim).toBe("none");

    await page.emulateMedia({ reducedMotion: "reduce" });
    const reduced = await animationSnapshot(title);
    expect(reduced.durationMs).toBeLessThan(20);

    await crossGuard(page, NEXT_GUARD_MS + 50);
    await board.getByRole("button", { name: /Próxima pergunta|Ver resultado/ }).click();
    await expect(page.getByTestId("game-board").or(page.getByTestId("game-result"))).toBeVisible();
  });

  test("Quiz progress moves by transform, keeps its width, and collapses with reduced motion", async ({ page, baseURL }) => {
    expect(baseURL).toBeTruthy();
    const quiz = new QuizPage(page, baseURL!);
    await quiz.open();
    await quiz.start();

    const fill = page.getByRole("progressbar").locator("span");
    const read = () => fill.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        inlineWidth: (el as HTMLElement).style.width,
        width: (el as HTMLElement).offsetWidth,
        track: (el.parentElement as HTMLElement).clientWidth,
        origin: style.transformOrigin,
        property: style.transitionProperty,
        duration: style.transitionDuration,
      };
    });

    await expect(fill).toHaveCSS("transform", "matrix(0.1, 0, 0, 1, 0, 0)");
    const first = await read();
    expect(first.inlineWidth).toBe("");
    expect(first.width).toBe(first.track);
    expect(first.origin.startsWith("0px")).toBe(true);
    expect(first.property).toBe("transform");
    expect(first.duration).toBe("0.18s");

    await quiz.answerAnyAndAdvance();
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    await expect(fill).toHaveCSS("transform", "matrix(0.2, 0, 0, 1, 0, 0)");
    expect((await read()).width).toBe(first.width);

    await page.emulateMedia({ reducedMotion: "reduce" });
    const reduced = await fill.evaluate((el) => Number.parseFloat(getComputedStyle(el).transitionDuration) * 1000);
    expect(reduced).toBeLessThan(20);
  });

  test("Connections wrong guess animates the title and leaves buttons still", async ({ page, baseURL }) => {
    expect(baseURL).toBeTruthy();

    const connections = new ConnectionsPage(page, baseURL!);
    await connections.open();

    const puzzle = fixedConnections;
    const visible = visibleLabels(puzzle.items, "pt-BR");
    const board = page.getByTestId("game-board");
    const submit = board.getByRole("button", { name: "Enviar" });

    const ids = puzzle.categories.map((cat) => cat.item_ids[0]!);
    for (const id of ids) {
      const label = visible.get(id);
      expect(label, `connections item ${id}`).toBeTruthy();
      await board.getByRole("button", { name: label!, exact: true }).click();
    }

    await expect(submit).toBeEnabled();
    await crossGuard(page, SUBMIT_GUARD_MS + 50);
    await submit.click();

    const bar = board.locator(".game-actions.is-incorrect");
    await expect(bar).toBeVisible();
    await expect(bar).toHaveAttribute("data-feedback", "incorrect");

    const title = bar.locator(".game-actions-title").first();
    await expect(title).toBeVisible();
    const snap = await animationSnapshot(title);
    expect(snap).toEqual({ animationName: "feedback-incorrect", durationMs: 180 });
    await expect(submit).toHaveCSS("animation-name", "none");
  });

  test("Grade correct guess animates the title", async ({ page, baseURL }) => {
    await new GridPage(page, baseURL!).open();
    const { candidate_pool, cells } = fixedGrid;
    const labels = visibleLabels(
      candidate_pool.map((candidate) => ({ id: candidate.id, canonical_name: candidate.canonical_name, labels: candidate.names })),
      "pt-BR",
    );
    const answer = labels.get(cells[0]!.valid_entity_ids[0]!)!;
    await page.locator('.grid-cell-btn[data-row="0"][data-col="0"]').click();
    await page.getByRole("option", { name: answer, exact: true }).click();

    const bar = page.locator(".grid-actions.is-correct");
    await expect(bar).toHaveAttribute("data-feedback", "correct");
    await expect(bar.locator(".game-actions-title")).toHaveCSS("animation-name", "feedback-correct");
    await expect(bar.locator(".btn").first()).toHaveCSS("animation-name", "none");
  });
});
