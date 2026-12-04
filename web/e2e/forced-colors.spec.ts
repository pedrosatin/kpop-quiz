import type { Page } from "@playwright/test";
import { expect, test } from "./fixtures/consent";
import { openQuizCustomize, QuizPage } from "./pages/quiz.page";
import { TimelinePage } from "./pages/timeline.page";

async function textHiddenByBackplate(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.color = "CanvasText";
    probe.style.background = "Canvas";
    document.body.append(probe);
    const canvas = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return [...document.querySelectorAll("main *, [role=dialog] *")]
      .filter((element) => [...element.childNodes].some((node) => node.nodeType === 3 && node.textContent?.trim()))
      .filter((element) => element.getBoundingClientRect().width > 0)
      .filter((element) => {
        const style = getComputedStyle(element);
        return style.forcedColorAdjust !== "none" && style.color === canvas;
      })
      .map((element) => `${element.className}: ${element.textContent?.trim().slice(0, 40)}`);
  });
}

test.describe("forced colors", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active", colorScheme: "dark" });
  });

  test("keeps the text of selected quiz choices readable", async ({ page, baseURL }) => {
    const quiz = new QuizPage(page, baseURL!);
    await quiz.open();
    await expect(page.getByTestId("hub-game-grid")).toBeVisible();
    expect(await textHiddenByBackplate(page)).toEqual([]);
    await page.getByTestId("games-menu-button").click();
    await expect(page.getByRole("dialog", { name: "Jogos de hoje" })).toBeVisible();
    expect(await textHiddenByBackplate(page)).toEqual([]);
    await page.keyboard.press("Escape");

    await openQuizCustomize(page);
    await expect(page.locator(".choice:has(input:checked)").first()).toBeVisible();
    expect(await textHiddenByBackplate(page)).toEqual([]);

    await quiz.start();
    await page.getByTestId("game-board").locator("label.option").first().click();
    await expect(page.locator(".option:has(input:checked)")).toBeVisible();
    expect(await textHiddenByBackplate(page)).toEqual([]);
  });

  test("keeps the text of timeline badges readable", async ({ page, baseURL }) => {
    const timeline = new TimelinePage(page, baseURL!);
    await timeline.open();
    await expect(page.locator(".timeline-card-badge").first()).toBeVisible();
    expect(await textHiddenByBackplate(page)).toEqual([]);
  });
});
