import { test, expect } from "./fixtures/consent";
import { QuizPage } from "./pages/quiz.page";
import { ConnectionsPage } from "./pages/connections.page";
import { NEXT_GUARD_MS } from "../src/components/Quiz/AnswerFeedback";
import { SUBMIT_GUARD_MS } from "../src/components/Connections/ConnectionsGameContent";
import { crossGuard } from "./helpers/guard-clock";
import { visibleLabels } from "./helpers/visible-names";
import { fixedCodeGroups, fixedConnections, fixedGrid } from "./helpers/fixed-daily";
import { GridPage } from "./pages/grid.page";
import { chooseCode } from "./helpers/code-picks";
import { RESULT_GUARD_MS } from "../src/components/Results/use-result-action-guard";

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

async function openCode(page: import("@playwright/test").Page) {
  await page.clock.setFixedTime(new Date(`${fixedCodeGroups.reference_date}T15:00:00Z`));
  await page.route("**/data/code-groups.daily.json", (request) => request.fulfill({ json: fixedCodeGroups }));
  await page.route("**/data/next/code-groups.daily.json", (request) => request.fulfill({ status: 404, body: "missing" }));
  await page.goto("/pt-br/codigo/");
  await expect(page.locator("#code-groups")).toBeVisible();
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

  test("Code guess and refusal animate the feedback line, never the buttons", async ({ page }) => {
    await openCode(page);
    const secret = fixedCodeGroups.secret as string[];
    await chooseCode(page, [secret[1]!, secret[0]!, secret[2]!, secret[3]!]);
    const submit = page.getByRole("button", { name: "Enviar palpite" });
    await submit.click();

    const line = page.locator(".code-feedback");
    await expect(line).toHaveAttribute("data-feedback", "attempt");
    const attempt = line.locator("p");
    await expect(attempt).toContainText("Tentativa 1:");
    expect(await animationSnapshot(attempt)).toEqual({ animationName: "feedback-result", durationMs: 180 });
    for (const button of await page.locator(".code-actions .btn").all()) await expect(button).toHaveCSS("animation-name", "none");

    await submit.click();
    await expect(line).toHaveAttribute("data-feedback", "incorrect");
    const refusal = line.locator("p");
    await expect(refusal).toContainText("Você já tentou esse palpite.");
    expect(await animationSnapshot(refusal)).toEqual({ animationName: "feedback-incorrect", durationMs: 180 });
    await expect(submit).toHaveCSS("animation-name", "none");

    await page.emulateMedia({ reducedMotion: "reduce" });
    expect((await animationSnapshot(refusal)).durationMs).toBeLessThan(20);
    await chooseCode(page, [secret[0]!, secret[2]!, secret[1]!, secret[3]!]);
    await submit.click();
    await expect(line).toHaveAttribute("data-feedback", "attempt");
    expect(await animationSnapshot(line.locator("p"))).toEqual({ animationName: "feedback-fade", durationMs: 150 });
  });

  test("Quiz question 1 enters once after Play: board fades, header scales, options only fade", async ({ page, baseURL }) => {
    const quiz = new QuizPage(page, baseURL!);
    await quiz.open();
    await quiz.start();

    const board = page.getByTestId("game-board");
    await expect(board).toHaveAttribute("data-enter", "");
    expect(await animationSnapshot(board)).toEqual({ animationName: "feedback-fade", durationMs: 200 });
    for (const header of [board.locator(".quiz-progress-header"), board.locator("#question-heading")]) {
      expect(await animationSnapshot(header)).toEqual({ animationName: "feedback-result", durationMs: 200 });
    }
    await expect(board.locator("label.option").first()).toHaveCSS("animation-name", "none");

    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await animationSnapshot(board)).toEqual({ animationName: "feedback-fade", durationMs: 150 });
    await expect(board.locator(".quiz-progress-header")).toHaveCSS("animation-name", "none");
    await page.emulateMedia({ reducedMotion: "no-preference" });

    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    await page.reload();
    await expect(page.getByTestId("game-board")).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "1");
    await expect(page.getByTestId("game-board")).not.toHaveAttribute("data-enter");

    await quiz.answerAnyAndAdvance();
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
    await expect(page.getByTestId("game-board")).not.toHaveAttribute("data-enter");
    await expect(page.getByTestId("game-board")).toHaveCSS("animation-name", "none");
    await expect(page.getByTestId("game-board").locator(".quiz-progress-header")).toHaveCSS("animation-name", "none");

    await page.reload();
    await expect(page.getByTestId("game-board")).toBeVisible();
    await expect(page.getByTestId("game-board")).not.toHaveAttribute("data-enter");
  });

  test("Copied label enters inside a still share button that keeps its width", async ({ page, context }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await openCode(page);
    await page.getByRole("button", { name: "Desistir" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Sim, desistir" }).click();
    const share = page.getByTestId("end-actions-share");
    await expect(share).toBeVisible();
    await crossGuard(page, RESULT_GUARD_MS + 50);
    const before = await share.evaluate((el) => el.getBoundingClientRect().width);
    await share.click();

    const label = share.locator(".share-label[data-copied]");
    await expect(label).toHaveText("Resultado copiado.");
    expect(await animationSnapshot(label)).toEqual({ animationName: "feedback-result", durationMs: 180 });
    await expect(share).toHaveCSS("animation-name", "none");
    expect(await share.evaluate((el) => el.getBoundingClientRect().width)).toBe(before);

    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await animationSnapshot(label)).toEqual({ animationName: "feedback-fade", durationMs: 150 });
  });

  test("How to play grows from its button; the button does not animate", async ({ page }) => {
    await openCode(page);
    const details = page.locator("details.how-to-play");
    const panel = details.locator(".how-to-play-panel");
    await details.locator("summary").click();
    await expect(details).toHaveAttribute("open", "");
    expect(await animationSnapshot(panel)).toEqual({ animationName: "how-to-play-enter", durationMs: 200 });
    const origin = await panel.evaluate((el) => ({ origin: getComputedStyle(el).transformOrigin, width: (el as HTMLElement).offsetWidth }));
    expect(origin.origin).toBe(`${origin.width}px 0px`);
    await expect(details.locator("summary")).toHaveCSS("animation-name", "none");

    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await animationSnapshot(panel)).toEqual({ animationName: "feedback-fade", durationMs: 150 });
  });
});
