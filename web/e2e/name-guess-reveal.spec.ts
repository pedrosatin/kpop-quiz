import type { CDPSession, Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures/consent";
import { expectBoardDirectReady } from "./helpers/boot";
import { fixedNameGuess, serveFixedNameGuess } from "./helpers/fixed-daily";
import { joinBaseUrl } from "../src/lib/join-base-url";

const PATH = "/pt-br/adivinhe/";
const TARGET = fixedNameGuess.target.normalized_name;
const SAVED = "ALICE";
const NEXT = "LIGHT";

test.skip(({ browserName }) => browserName !== "chromium", "the reveal is held still through CDP");

async function openBoard(page: Page, baseURL: string): Promise<void> {
  await serveFixedNameGuess(page);
  await page.goto(joinBaseUrl(baseURL, PATH));
  await expectBoardDirectReady(page);
}

function board(page: Page): Locator {
  return page.getByTestId("game-board");
}

function key(page: Page, letter: string): Locator {
  return board(page).locator(`.keyboard-key[data-key="${letter}"]`);
}

function rowCells(page: Page, n: number): Locator {
  return board(page).getByRole("group", { name: `Palpite ${n}`, exact: true }).getByRole("img");
}

async function typeLetters(page: Page, word: string): Promise<void> {
  for (const letter of word) await key(page, letter).click();
}

async function send(page: Page, word: string): Promise<void> {
  await typeLetters(page, word);
  await key(page, "ENTER").click();
}

async function sendAndSettle(page: Page, word: string, row: number): Promise<void> {
  await send(page, word);
  await expect(rowCells(page, row).first()).not.toHaveAttribute("data-status", "active");
  await expect(board(page).locator("[data-reveal]")).toHaveCount(0);
}

async function holdMotion(page: Page): Promise<CDPSession> {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Animation.enable");
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 0 });
  return cdp;
}

async function releaseMotion(cdp: CDPSession): Promise<void> {
  await cdp.send("Animation.setPlaybackRate", { playbackRate: 1 });
}

function cellMotion(cells: Locator) {
  return cells.evaluateAll((elements) => elements.map((el) => {
    const style = getComputedStyle(el);
    const animations = el.getAnimations();
    return {
      name: style.animationName,
      delay: style.animationDelay.split(",")[0]!.trim(),
      duration: style.animationDuration.split(",")[0]!.trim(),
      running: animations.length,
      movesTransform: animations.some((animation) =>
        (animation.effect as KeyframeEffect).getKeyframes().some((frame) => "transform" in frame),
      ),
    };
  }));
}

function pieceEdge(cells: Locator, fraction?: number) {
  return cells.evaluateAll((elements, at) => elements.map((el) => {
    if (at !== undefined) {
      const delay = parseFloat(getComputedStyle(el).animationDelay) * 1000;
      const flip = parseFloat(getComputedStyle(el).animationDuration) * 1000;
      for (const animation of el.getAnimations()) animation.currentTime = delay + flip * at;
    }
    const style = getComputedStyle(el);
    return { shadow: style.boxShadow, width: style.borderTopWidth, color: style.borderTopColor };
  }), fraction);
}

test.describe("name guess reveal", () => {
  test("a saved row stays still after a reload", async ({ page, baseURL }) => {
    await openBoard(page, baseURL!);
    await sendAndSettle(page, SAVED, 1);

    await page.reload();
    await expectBoardDirectReady(page);
    await expect(rowCells(page, 1).first()).toHaveAttribute("data-status", "absent");

    const motion = await cellMotion(board(page).locator(".name-guess-cell"));
    expect(motion.every(({ name, running }) => name === "none" && running === 0)).toBe(true);
    await expect(board(page).locator("[data-reveal]")).toHaveCount(0);
  });

  test("only the row just sent turns, left to right, the next guess types meanwhile and the keys change when it ends", async ({ page, baseURL }) => {
    await openBoard(page, baseURL!);
    await sendAndSettle(page, SAVED, 1);
    const cdp = await holdMotion(page);

    await send(page, NEXT);
    await expect(rowCells(page, 2).first()).toHaveAttribute("data-reveal", "");

    const fresh = await cellMotion(rowCells(page, 2));
    expect(fresh.map(({ delay }) => delay)).toEqual(["0s", "0.07s", "0.13s", "0.18s", "0.22s"]);
    expect(fresh.every(({ name, duration, movesTransform }) => name !== "none" && duration === "0.25s" && movesTransform)).toBe(true);
    const saved = await cellMotion(rowCells(page, 1));
    expect(saved.every(({ name, running }) => name === "none" && running === 0)).toBe(true);
    await expect(rowCells(page, 2).nth(4)).toHaveAccessibleName("Posição 5: letra T, está em outra posição");
    await expect(key(page, "T")).not.toHaveAttribute("data-status");

    await typeLetters(page, TARGET.slice(0, 3));
    await expect(rowCells(page, 3).nth(2)).toHaveAccessibleName(`Posição 3: letra ${TARGET[2]}`);

    await releaseMotion(cdp);
    await expect(key(page, "T")).toHaveAttribute("data-status", "present");
    await expect(board(page).locator("[data-reveal]")).toHaveCount(0);
  });

  test("each letter keeps the typed ring and shadow until the middle of its turn", async ({ page, baseURL }) => {
    await openBoard(page, baseURL!);
    await typeLetters(page, NEXT);
    const typed = await pieceEdge(rowCells(page, 1));
    expect(new Set(typed.map((edge) => JSON.stringify(edge))).size).toBe(1);
    const cdp = await holdMotion(page);

    await key(page, "ENTER").click();
    await expect(rowCells(page, 1).first()).toHaveAttribute("data-reveal", "");

    expect(await pieceEdge(rowCells(page, 1), 0)).toEqual(typed);
    expect(await pieceEdge(rowCells(page, 1), 0.49)).toEqual(typed);
    const turned = await pieceEdge(rowCells(page, 1), 0.51);
    expect(turned.every((edge) => edge.shadow !== typed[0]!.shadow && edge.color !== typed[0]!.color)).toBe(true);

    await releaseMotion(cdp);
    await expect(board(page).locator("[data-reveal]")).toHaveCount(0);
  });

  test("in forced colors, each letter keeps a 2px solid edge until the middle of its turn", async ({ page, baseURL }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await openBoard(page, baseURL!);
    await typeLetters(page, NEXT);
    const cdp = await holdMotion(page);

    await key(page, "ENTER").click();
    await expect(rowCells(page, 1).first()).toHaveAttribute("data-reveal", "");

    const edge = (fraction: number) => rowCells(page, 1).evaluateAll((elements, at) => elements.map((el) => {
      const delay = parseFloat(getComputedStyle(el).animationDelay) * 1000;
      const flip = parseFloat(getComputedStyle(el).animationDuration) * 1000;
      for (const animation of el.getAnimations()) animation.currentTime = delay + flip * at;
      const style = getComputedStyle(el);
      return `${style.borderTopWidth} ${style.borderTopStyle}`;
    }), fraction);
    expect(await edge(0)).toEqual(Array(NEXT.length).fill("2px solid"));
    expect(await edge(0.49)).toEqual(Array(NEXT.length).fill("2px solid"));
    expect((await edge(0.51)).every((value) => value !== "2px solid")).toBe(true);

    await releaseMotion(cdp);
    await expect(board(page).locator("[data-reveal]")).toHaveCount(0);
  });

  test("the final row turns before the result title enters with data-feedback", async ({ page, baseURL }) => {
    await openBoard(page, baseURL!);
    const cdp = await holdMotion(page);

    await send(page, TARGET);
    await expect(rowCells(page, 1).first()).toHaveAttribute("data-reveal", "");
    await expect(page.getByTestId("game-result")).toHaveCount(0);
    await expect(board(page).getByRole("group", { name: "Teclado", exact: true })).toBeVisible();
    await expect(board(page).locator(".name-guess-actions")).not.toHaveClass(/is-correct/);

    await releaseMotion(cdp);
    const title = board(page).locator(".name-guess-result-title");
    await expect(title).toHaveAttribute("data-feedback", "result");
    await expect(title).toBeFocused();
    await expect(board(page).locator(".name-guess-actions")).toHaveClass(/is-correct/);
    await expect(board(page).locator(".name-guess-actions")).not.toHaveAttribute("data-feedback");
  });

  test.describe("with reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("the row fades its colors together in 150 ms without turning, and the keys change at once", async ({ page, baseURL }) => {
      await openBoard(page, baseURL!);
      const cdp = await holdMotion(page);

      await send(page, NEXT);
      await expect(rowCells(page, 1).first()).toHaveAttribute("data-reveal", "");

      const motion = await cellMotion(rowCells(page, 1));
      expect(motion.every(({ delay, duration, running, movesTransform }) =>
        delay === "0s" && duration === "0.15s" && running > 0 && !movesTransform,
      )).toBe(true);
      await expect(key(page, "T")).toHaveAttribute("data-status", "present");

      await releaseMotion(cdp);
      await expect(board(page).locator("[data-reveal]")).toHaveCount(0);
    });

    test("the row fades from the typed ring and shadow", async ({ page, baseURL }) => {
      await openBoard(page, baseURL!);
      await typeLetters(page, NEXT);
      const cells = rowCells(page, 1);
      const typed = (await pieceEdge(cells))[0]!;
      await expect.poll(() => pieceEdge(cells)).toEqual(Array(NEXT.length).fill(typed));
      const cdp = await holdMotion(page);

      await key(page, "ENTER").click();
      await expect(rowCells(page, 1).first()).toHaveAttribute("data-reveal", "");
      expect(await pieceEdge(cells, 0)).toEqual(Array(NEXT.length).fill(typed));

      await releaseMotion(cdp);
      await expect(board(page).locator("[data-reveal]")).toHaveCount(0);
    });
  });

  test.describe("with forced colors", () => {
    test.use({ forcedColors: "active" });

    test("the typed piece keeps a 2px border", async ({ page, baseURL }) => {
      await openBoard(page, baseURL!);
      await typeLetters(page, NEXT.slice(0, 1));
      await expect(rowCells(page, 1).first()).toHaveCSS("border-top-width", "2px");
    });
  });
});
