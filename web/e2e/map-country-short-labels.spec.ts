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

test("390: USA choice fits one line and keeps the full accessible name", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openEnMap(page);

  await page.addStyleTag({
    content: `
      .map-pilot-answers { display: block !important; width: 390px; max-width: 390px; }
      .map-pilot-country-list { grid-template-columns: 1fr 1fr; }
      .map-pilot-select { display: none !important; }
    `,
  });

  const usa = page.getByTestId("answer-country-US");
  await expect(usa).toBeVisible();
  await expect(usa).toHaveText(/^USA$/);
  await expect(usa).toHaveAttribute("aria-label", "United States of America");

  const metrics = await usa.evaluate((button) => {
    const style = getComputedStyle(button);
    const range = document.createRange();
    range.selectNodeContents(button);
    return {
      whiteSpace: style.whiteSpace,
      text: button.textContent?.trim() ?? "",
      textRects: range.getClientRects().length,
      overflowX: button.scrollWidth > button.clientWidth + 1,
    };
  });
  expect(metrics.text).toBe("USA");
  expect(metrics.whiteSpace).toBe("nowrap");
  expect(metrics.textRects).toBe(1);
  expect(metrics.overflowX).toBe(false);

  await expect(page.locator("select.map-pilot-select option", { hasText: /^USA$/ })).toHaveCount(1);
});

test("desktop EN: USA button shows the short label with the full accessible name", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openEnMap(page);

  const usa = page.getByTestId("answer-country-US");
  await expect(usa).toBeVisible();
  await expect(usa).toHaveText(/^USA$/);
  await expect(usa).toHaveAttribute("aria-label", "United States of America");
});
