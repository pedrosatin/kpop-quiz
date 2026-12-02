import { expect, test } from "./fixtures/feedback-build";
import { QuizPage } from "./pages/quiz.page";
import { LOCAL_BUILD_TAG } from "./target";

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

test("on a phone the optional feedback comment box is 16px or more", { tag: LOCAL_BUILD_TAG }, async ({ page, feedbackURL }) => {
  test.setTimeout(90_000);
  await page.route("https://tbbc.app/api/rating", (route) => route.fulfill({ status: 201, json: { ok: true, id: "vote-id" } }));
  const quiz = new QuizPage(page, feedbackURL);
  await quiz.open();
  await quiz.start();
  await quiz.answerAllAny();
  await page.getByRole("button", { name: "Gostei", exact: true }).click();
  const comment = page.getByLabel("Comentário opcional");
  await expect(comment).toBeVisible();
  const size = await comment.evaluate((element) => Number.parseFloat(getComputedStyle(element).fontSize));
  expect(size, "16px or more keeps iOS from zooming on focus").toBeGreaterThanOrEqual(16);
});
