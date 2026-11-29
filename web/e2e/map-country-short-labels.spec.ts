import { expect, test } from "@playwright/test";
import { CONSENT_STORAGE_KEY } from "../src/components/Consent/ConsentBanner";
import { serveFixedMap } from "./helpers/fixed-daily";

test.describe.configure({ mode: "parallel" });

async function openEnMap(page: import("@playwright/test").Page) {
  await serveFixedMap(page);
  await page.addInitScript((key) => window.localStorage.setItem(key, "rejected"), CONSENT_STORAGE_KEY);
  await page.goto("/en/map/");
  await expect(page.locator(".map-pilot-target").first()).toBeAttached();
}

test("390 EN: mobile select keeps full country name without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openEnMap(page);

  const select = page.locator("select.map-pilot-select");
  await expect(select).toBeVisible();
  await expect(
    select.locator("option", { hasText: /^United States of America$/ }),
  ).toHaveCount(1);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(overflow).toBe(false);
});

test("desktop EN: USA button fits one line and preserves Label in Name", async ({ page }) => {
  for (const width of [960, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await openEnMap(page);

    const usa = page.getByTestId("answer-country-US");
    await expect(usa).toBeVisible();
    await expect(usa).toHaveText(/^USA$/);
    await expect(usa).toHaveAttribute("aria-label", "USA, United States of America");

    const metrics = await usa.evaluate((button) => {
      const style = getComputedStyle(button);
      const range = document.createRange();
      range.selectNodeContents(button);
      return {
        whiteSpace: style.whiteSpace,
        textRects: range.getClientRects().length,
        overflowX: button.scrollWidth > button.clientWidth + 1,
      };
    });
    expect(metrics.whiteSpace).toBe("nowrap");
    expect(metrics.textRects).toBe(1);
    expect(metrics.overflowX).toBe(false);
  }
});
