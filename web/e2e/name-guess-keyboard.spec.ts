import { expect, test } from "./fixtures/consent";
import { expectBoardDirectReady } from "./helpers/boot";
import { fixedNameGuess, serveFixedNameGuess } from "./helpers/fixed-daily";
import { joinBaseUrl } from "../src/lib/join-base-url";

const ACCENTED: Record<string, string> = { A: "Á", C: "Ç", E: "È", I: "Í", N: "Ñ", O: "Ö", U: "Ü" };

const locales = [
  {
    id: "pt",
    path: "/pt-br/adivinhe/",
    row: (n: number) => `Palpite ${n}`,
    tile: (pos: number, letter: string) => `Posição ${pos}: letra ${letter}`,
    empty: (pos: number) => `Posição ${pos}: vazia`,
    full: (length: number) => `O nome de hoje tem ${length} letras.`,
  },
  {
    id: "en",
    path: "/en/guess/",
    row: (n: number) => `Guess ${n}`,
    tile: (pos: number, letter: string) => `Position ${pos}: letter ${letter}`,
    empty: (pos: number) => `Position ${pos}: empty`,
    full: (length: number) => `Today's name has ${length} letters.`,
  },
];

/** A valid wrong guess with at least one letter that has an accented form. */
function pickGuess(): { guess: string; length: number } {
  const puzzle = fixedNameGuess;
  const guess = puzzle.valid_guesses.find(
    (word) => word !== puzzle.target.normalized_name
      && word.length === puzzle.word_length
      && [...word].some((letter) => letter in ACCENTED),
  );
  expect(guess, "need a wrong valid guess with an accentable letter").toBeTruthy();
  return { guess: guess!, length: puzzle.word_length };
}

/**
 * Types a letter as a keyboard with dead keys does: a "Dead" keydown, then a
 * keydown whose key is the accented letter. Playwright's keyboard only knows
 * the US layout, so this goes through the browser's input pipeline (CDP).
 */
async function typeAccented(page: import("@playwright/test").Page, accented: string): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Dead", code: "Quote", windowsVirtualKeyCode: 222 });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Dead", code: "Quote", windowsVirtualKeyCode: 222 });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: accented, text: accented, unmodifiedText: accented });
  await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: accented });
  await cdp.detach();
}

test.describe("name guess keyboard input", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "accented keys are sent through CDP");

  for (const locale of locales) {
    test(`${locale.id}: accented keys type the base letter, a full row says its length, Enter submits`, async ({ page, baseURL }) => {
      const { guess, length } = pickGuess();
      await serveFixedNameGuess(page);
      await page.goto(joinBaseUrl(baseURL!, locale.path));
      await expectBoardDirectReady(page);

      for (const letter of guess) {
        if (ACCENTED[letter]) await typeAccented(page, ACCENTED[letter]);
        else await page.keyboard.press(letter.toLowerCase());
      }

      const board = page.getByTestId("game-board");
      const row1 = board.getByRole("group", { name: locale.row(1), exact: true });
      for (let i = 0; i < guess.length; i += 1) {
        await expect(row1.getByRole("img").nth(i)).toHaveAttribute("aria-label", locale.tile(i + 1, guess[i]!));
      }

      const live = board.locator(".game-actions-message");
      await expect(live).toBeEmpty();
      await typeAccented(page, "È");
      await expect(live).toHaveText(locale.full(length));
      await expect(row1.getByRole("img").last()).toHaveAttribute("aria-label", locale.tile(length, guess.at(-1)!));

      await page.keyboard.press("Enter");
      await expect(row1.getByRole("img").first()).not.toHaveAttribute("data-status", "active");
      await expect(board.getByRole("group", { name: locale.row(2), exact: true }).getByRole("img").first())
        .toHaveAttribute("aria-label", locale.empty(1));
    });

    test(`${locale.id}: Enter on a focused letter key submits, Space types the letter once`, async ({ page, baseURL }) => {
      const { guess } = pickGuess();
      await serveFixedNameGuess(page);
      await page.goto(joinBaseUrl(baseURL!, locale.path));
      await expectBoardDirectReady(page);

      const board = page.getByTestId("game-board");
      const row1 = board.getByRole("group", { name: locale.row(1), exact: true });
      const prefix = guess.slice(0, -1);
      for (let i = 0; i < prefix.length; i += 1) {
        await page.keyboard.press(prefix[i]!.toLowerCase());
        // Wait for the board cell before the next key so focus/Space do not
        // race a pending re-render of the virtual keyboard after addLetter.
        await expect(row1.getByRole("img").nth(i)).toHaveAttribute(
          "aria-label",
          locale.tile(i + 1, prefix[i]!),
        );
      }

      const lastKey = board.locator(`[data-key="${guess.at(-1)}"]`);
      await lastKey.focus();
      await expect(lastKey).toBeFocused();
      await page.keyboard.press("Space");

      await expect(row1.getByRole("img").last()).toHaveAttribute("aria-label", locale.tile(guess.length, guess.at(-1)!));
      await expect(row1.getByRole("img").first()).toHaveAttribute("data-status", "active");

      await page.keyboard.press("Enter");
      await expect(row1.getByRole("img").first()).not.toHaveAttribute("data-status", "active");
      // The focused key's letter was not typed again into the next row.
      const row2 = board.getByRole("group", { name: locale.row(2), exact: true });
      await expect(row2.getByRole("img").first()).toHaveAttribute("aria-label", locale.empty(1));
      await expect(board.locator(".game-actions-message")).toBeEmpty();
    });
  }

  test("pt: typed letters do not animate; the too-many warning shakes in 180 ms, under 20 ms with reduced motion", async ({ page, baseURL }) => {
    const { guess } = pickGuess();
    await serveFixedNameGuess(page);
    await page.goto(joinBaseUrl(baseURL!, "/pt-br/adivinhe/"));
    await expectBoardDirectReady(page);

    const board = page.getByTestId("game-board");
    const cells = board.getByRole("group", { name: "Palpite 1", exact: true }).getByRole("img");
    const key = (letter: string) => board.locator(`.keyboard-key[data-key="${letter}"]`);
    for (let i = 0; i < guess.length; i += 1) {
      await key(guess[i]!).click();
      await expect(cells.nth(i)).toHaveAttribute("data-status", "active");
      const motion = await cells.nth(i).evaluate((cell) => {
        const style = getComputedStyle(cell);
        return { animation: style.animationName, transform: style.transform, transition: style.transitionDuration };
      });
      expect(motion).toEqual({ animation: "none", transform: "none", transition: "0s" });
    }

    await key("S").click();
    const warning = board.locator(".name-guess-toast");
    await expect(warning).toBeVisible();
    const warningMotion = await warning.evaluate((el) => {
      const style = getComputedStyle(el);
      return { name: style.animationName, duration: style.animationDuration };
    });
    expect(warningMotion).toEqual({ name: "feedback-incorrect", duration: "0.18s" });

    await page.emulateMedia({ reducedMotion: "reduce" });
    const reduced = await warning.evaluate((el) => Number.parseFloat(getComputedStyle(el).animationDuration) * 1000);
    expect(reduced).toBeLessThan(20);
  });
});

for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
  test(`invalid name leaves attempts and keyboard in place at ${viewport.width}px`, async ({ page, baseURL }) => {
    await page.setViewportSize(viewport);
    await serveFixedNameGuess(page);
    await page.goto(joinBaseUrl(baseURL!, "/en/guess/"));
    await expectBoardDirectReady(page);
    const keyboard = page.locator(".virtual-keyboard");
    await page.keyboard.type("Z".repeat(fixedNameGuess.word_length));
    const before = await keyboard.boundingBox();
    await page.keyboard.press("Enter");
    const toast = page.locator(".name-guess-toast");
    await expect(toast).toBeVisible();
    const error = (await toast.boundingBox())!;
    const hud = (await page.locator(".name-guess-hud").boundingBox())!;
    expect(error.y + error.height <= hud.y || error.y >= hud.y + hud.height ||
      error.x + error.width <= hud.x || error.x >= hud.x + hud.width).toBe(true);
    expect((await keyboard.boundingBox())!.y).toBe(before!.y);
  });
}
