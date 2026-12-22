import { expect, test } from "./fixtures/consent-build";
import { LOCAL_BUILD_TAG } from "./target";
import { CONSENT_STORAGE_KEY } from "../src/components/Consent/ConsentBanner";
import { joinBaseUrl } from "../src/lib/join-base-url";
import { expectBoardDirectReady } from "./helpers/boot";
import { fixedNameGuess, serveFixedNameGuess } from "./helpers/fixed-daily";

test("typing a guess leaves cookie consent undecided", { tag: LOCAL_BUILD_TAG }, async ({ page, consentURL }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await serveFixedNameGuess(page);
  await page.goto(joinBaseUrl(consentURL, "/en/guess/"));
  await expectBoardDirectReady(page);
  const banner = page.locator(".consent-banner");
  await expect(banner.getByRole("button", { name: "Decline" })).toBeFocused();
  const guess = fixedNameGuess.valid_guesses.find(word =>
    word.length === fixedNameGuess.word_length && word !== fixedNameGuess.target.normalized_name
  )!;
  await page.keyboard.type(guess);
  await page.keyboard.press("Enter");
  await expect(page.locator(".name-guess-hud")).toContainText("5/6");
  await expect(banner).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), CONSENT_STORAGE_KEY)).toBeNull();
});
