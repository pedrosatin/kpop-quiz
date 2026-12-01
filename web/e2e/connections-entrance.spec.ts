import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./fixtures/consent";
import { ConnectionsPage } from "./pages/connections.page";
import { fixedConnections } from "./helpers/fixed-daily";
import { visibleLabels } from "./helpers/visible-names";
import { crossGuard } from "./helpers/guard-clock";
import { SUBMIT_GUARD_MS } from "../src/components/Connections/ConnectionsGameContent";

const puzzle = fixedConnections;
const labels = visibleLabels(puzzle.items, "pt-BR");
const categoryLabel = (index: number) => puzzle.categories[index]!.label["pt-BR"]!;

const banners = (page: Page) => page.locator(".connections-solved-categories .connections-banner");

async function solve(page: Page, index: number): Promise<void> {
  const board = page.getByTestId("game-board");
  for (const id of puzzle.categories[index]!.item_ids) {
    await board.getByRole("button", { name: labels.get(id)!, exact: true }).click();
  }
  await crossGuard(page, SUBMIT_GUARD_MS + 50);
  await board.getByRole("button", { name: "Enviar" }).click();
}

async function giveUp(page: Page): Promise<void> {
  await page.getByTestId("game-board").getByRole("button", { name: "Desistir" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Sim, desistir" }).click();
  await expect(page.getByTestId("game-result")).toBeVisible();
}

function entrance(banner: Locator) {
  return banner.evaluate((el) => {
    const style = getComputedStyle(el);
    const frames = el.getAnimations().flatMap((animation) => (animation.effect as KeyframeEffect).getKeyframes());
    return {
      name: style.animationName,
      duration: style.animationDuration,
      delay: style.animationDelay,
      moves: frames.some((frame) => "transform" in frame),
      fades: frames.some((frame) => frame.opacity === "0"),
    };
  });
}

async function expectOrder(page: Page, indexes: number[]): Promise<void> {
  await expect(banners(page)).toHaveCount(indexes.length);
  for (const [position, index] of indexes.entries()) {
    await expect(banners(page).nth(position).locator(".connections-banner-title")).toContainText(categoryLabel(index));
  }
}

test.describe("Connections banner entrance", () => {
  test("only the banner solved now enters; tiles and earlier banners stay still; a reload animates none", async ({ page, baseURL }) => {
    const connections = new ConnectionsPage(page, baseURL!);
    await connections.open();

    await solve(page, 1);
    await expectOrder(page, [1]);
    expect(await entrance(banners(page).first())).toMatchObject({ duration: "0.2s", delay: "0s", moves: true, fades: true });

    await solve(page, 0);
    await expectOrder(page, [1, 0]);
    expect((await entrance(banners(page).first())).name).toBe("none");
    const solved = await entrance(banners(page).nth(1));
    expect(solved.name).not.toBe("none");
    expect(solved).toMatchObject({ duration: "0.2s", delay: "0s", moves: true });
    expect(await page.locator(".connections-grid").evaluate((grid) => grid.getAnimations({ subtree: true }).length)).toBe(0);

    await page.reload();
    await expectOrder(page, [1, 0]);
    for (const banner of await banners(page).all()) {
      expect((await entrance(banner)).name).toBe("none");
    }
  });

  test("giving up keeps the solved banner first and reveals the rest in a short wave", async ({ page, baseURL }) => {
    const connections = new ConnectionsPage(page, baseURL!);
    await connections.open();

    await solve(page, 1);
    await expectOrder(page, [1]);
    await giveUp(page);

    await expectOrder(page, [1, 0, 2, 3]);
    expect((await entrance(banners(page).first())).name).toBe("none");
    const revealed = await Promise.all((await banners(page).all()).slice(1).map(entrance));
    expect(revealed.map((banner) => banner.delay)).toEqual(["0s", "0.05s", "0.09s"]);
    for (const banner of revealed) {
      expect(banner.name).not.toBe("none");
      expect(banner).toMatchObject({ duration: "0.18s", moves: true, fades: true });
    }
  });

  test("losing on the fourth mistake reveals all four banners in order", async ({ page, baseURL }) => {
    const connections = new ConnectionsPage(page, baseURL!);
    await connections.open();
    await connections.loseWithWrongGuesses();

    await expectOrder(page, [0, 1, 2, 3]);
    const revealed = await Promise.all((await banners(page).all()).map(entrance));
    expect(revealed.map((banner) => banner.delay)).toEqual(["0s", "0.05s", "0.09s", "0.12s"]);
    expect(revealed.every((banner) => banner.duration === "0.18s" && banner.name !== "none")).toBe(true);
  });

  test("reduced motion fades the banners in 150ms, with no scale and no delay", async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const connections = new ConnectionsPage(page, baseURL!);
    await connections.open();

    await solve(page, 1);
    await expectOrder(page, [1]);
    const solved = await entrance(banners(page).first());
    expect(solved.name).not.toBe("none");
    expect(solved).toMatchObject({ duration: "0.15s", delay: "0s", moves: false, fades: true });

    await giveUp(page);
    await expectOrder(page, [1, 0, 2, 3]);
    const revealed = await Promise.all((await banners(page).all()).slice(1).map(entrance));
    for (const banner of revealed) {
      expect(banner.name).not.toBe("none");
      expect(banner).toMatchObject({ duration: "0.15s", delay: "0s", moves: false, fades: true });
    }
  });
});
