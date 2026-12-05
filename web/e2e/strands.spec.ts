import { test, expect } from "./fixtures/consent";
import { fixedStrands, serveFixedStrands } from "./helpers/fixed-daily";
import { StrandsPage } from "./pages/strands.page";

test.describe("strands playthrough", () => {
  for (const width of [320, 421, 480]) {
    test(`progress fits at ${width}px with doubled text`, async ({ page, baseURL }) => {
      await page.setViewportSize({ width, height: 740 });
      await new StrandsPage(page, baseURL!).open();
      await page.addStyleTag({ content: "html { font-size: 200%; }" });
      const progress = page.locator(".strands-progress");
      await expect(progress).toBeVisible();
      const fits = await progress.evaluate((list) => {
        const bounds = list.getBoundingClientRect();
        return bounds.left >= 0 && bounds.right <= window.innerWidth && Array.from(list.children).every((item) => {
          const { left, right } = item.getBoundingClientRect();
          return left >= bounds.left && right <= bounds.right;
        });
      });
      expect(fits).toBe(true);
    });
  }

  test("finds words by drag and by tap+Confirm, finds the spangram, finishes and shares", async ({
    page,
    baseURL,
  }) => {
    const puzzle = await serveFixedStrands(page);
    const strands = new StrandsPage(page, baseURL!);
    await strands.open({ served: true });

    const spangram = puzzle.words.find((word) => word.is_spangram)!;
    const members = puzzle.words.filter((word) => !word.is_spangram);
    const dragWord = members[0]!;
    const tapWord = members[1]!;

    await strands.findByDrag(dragWord);
    await strands.expectFoundCount(1);

    await strands.findByTapConfirm(tapWord);
    await strands.expectFoundCount(2);

    await strands.findByDrag(spangram);
    await strands.expectSpangramFound();
    await strands.expectFoundCount(3);
    const themeLabel = page.locator(".strands-theme-label");
    const { focus, muted } = await themeLabel.evaluate((label) => {
      const probe = document.createElement("span");
      label.append(probe);
      probe.style.color = "var(--color-focus)";
      probe.style.backgroundColor = "var(--color-text-muted)";
      const style = getComputedStyle(probe);
      const colors = { focus: style.color, muted: style.backgroundColor };
      probe.remove();
      return colors;
    });
    await expect(themeLabel).toHaveCSS("color", muted);
    const foundCells = page.locator(".word-search-cell.is-spangram.is-found");
    await expect(foundCells).toHaveCount(spangram.cells.length);
    for (const cell of await foundCells.all()) {
      await expect(cell).toHaveCSS("outline-width", "2px");
      await expect(cell).toHaveCSS("outline-color", focus);
    }
    await expect(page.locator('[data-spangram="true"]')).toHaveCSS(
      "box-shadow",
      `${focus} 0px 0px 0px 2px inset`,
    );


    for (const word of members.slice(2)) {
      await strands.findByDrag(word);
    }

    await strands.expectResult();
    await expect(page.getByTestId("found-counter")).toHaveCount(0);

    await page.evaluate(() => {
      Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    });
    await page.getByRole("button", { name: /Copiar resultado|Copy result/ }).click();
    const shareField = page.locator(".word-search-result textarea, .strands-result textarea").first();
    await expect(shareField).toBeVisible();
    const shareText = await shareField.inputValue();
    expect(shareText).toMatch(/Palavras conectadas|Strands/);
    expect(shareText).toContain(`${puzzle.words.length}/${puzzle.words.length}`);
    expect(shareText).toMatch(/palavras-conectadas\/\?s=strands|strands\/\?s=strands/);
  });

  test("frozen fixture is the Girls' Generation board of the fixed day", () => {
    expect(fixedStrands.reference_date).toBe("2026-09-17");
    expect(fixedStrands.theme["pt-BR"]).toMatch(/Girls' Generation/);
    expect(fixedStrands.words.some((word) => word.is_spangram && word.word === "GIRLSGENERATION")).toBe(
      true,
    );
  });
});
