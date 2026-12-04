import { expect, test } from "./fixtures/consent";
import { expectBoardDirectReady } from "./helpers/boot";
import { serveFixedNameGuess } from "./helpers/fixed-daily";
import { joinBaseUrl } from "../src/lib/join-base-url";

const PATHS = ["/pt-br/adivinhe/", "/en/guess/"] as const;
const WIDTHS = [320, 360, 390] as const;

test.describe("name guess with system text at 200%", () => {
  for (const path of PATHS) {
    for (const width of WIDTHS) {
      test(`${path} at ${width}px: keyboard, HUD and about text stay inside the viewport`, async ({ page, baseURL }) => {
        await page.setViewportSize({ width, height: 800 });
        await serveFixedNameGuess(page);
        await page.goto(joinBaseUrl(baseURL!, path));
        await expectBoardDirectReady(page);
        await page.addStyleTag({ content: "html { font-size: 200% }" });
        await page.evaluate(() => document.fonts.ready);

        const layout = await page.evaluate(() => {
          const root = document.documentElement;
          const game = [...document.querySelectorAll<HTMLElement>("#name-guess")].find((el) => !el.closest("[inert]"))!;
          const card = game.getBoundingClientRect();
          const keys = [...game.querySelectorAll<HTMLElement>(".keyboard-key")].map((key) => key.getBoundingClientRect());
          const rows = [...game.querySelectorAll<HTMLElement>(".keyboard-row")].map((row) =>
            [...row.querySelectorAll<HTMLElement>(".keyboard-key:not(.key-action)")].map((key) => key.getBoundingClientRect().width));
          const label = game.querySelector(".name-guess-hud .hud-label")!.getBoundingClientRect();
          const value = game.querySelector(".name-guess-hud .hud-value")!.getBoundingClientRect();
          const date = game.querySelector(".name-guess-hud .name-guess-date")!.getBoundingClientRect();
          const textPastViewport = [...document.querySelectorAll<HTMLElement>(".game-about")].flatMap((about) => {
            const walker = document.createTreeWalker(about, NodeFilter.SHOW_TEXT);
            const overflowing: string[] = [];
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              const range = document.createRange();
              range.selectNodeContents(node);
              if ([...range.getClientRects()].some((rect) => rect.right > root.clientWidth + 0.5)) overflowing.push(node.textContent ?? "");
            }
            return overflowing;
          });
          return {
            pastViewport: [game, ...document.querySelectorAll<HTMLElement>(".game-about *")]
              .filter((el) => el.getBoundingClientRect().right > root.clientWidth + 0.5).length,
            textPastViewport,
            keysOutside: keys.filter((key) => key.left < card.left - 0.5 || key.right > card.right + 0.5).length,
            firstRowLetter: Math.min(...rows[0]!),
            lastRowLetter: Math.min(...rows[2]!),
            hudOverlap: date.bottom > value.top + 0.5 && date.top < value.bottom - 0.5 && date.right > value.left + 0.5 && date.left < value.right - 0.5,
            labelOutside: label.right > card.right + 0.5 || date.right > card.right + 0.5,
          };
        });

        expect(layout.pastViewport).toBe(0);
        expect(layout.textPastViewport).toEqual([]);
        expect(layout.keysOutside).toBe(0);
        expect(layout.lastRowLetter).toBeGreaterThanOrEqual(layout.firstRowLetter - 1);
        expect(layout.hudOverlap).toBe(false);
        expect(layout.labelOutside).toBe(false);
      });
    }
  }
});
