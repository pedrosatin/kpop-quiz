import type { Page } from "@playwright/test";

type ShiftWindow = { __cls: number };

export async function observeLayoutShift(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.assign(window, { __cls: 0 });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as unknown as { value: number; hadRecentInput: boolean };
        if (!shift.hadRecentInput) (window as unknown as ShiftWindow).__cls += shift.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
}

export function readLayoutShift(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as ShiftWindow).__cls);
}

export function resetLayoutShift(page: Page): Promise<void> {
  return page.evaluate(() => {
    (window as unknown as ShiftWindow).__cls = 0;
  });
}

export async function settleFrames(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
  });
}

/** The prefetch runtime (page.*.js) is a module script in every page: holding it blocks DOMContentLoaded. */
export const ISLAND_SCRIPT = /\/_astro\/(?!page\.).+\.js(\?.*)?$/;

export async function holdIslandsAndData(page: Page): Promise<() => void> {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  const wait = async (route: { fallback: () => Promise<void> }) => {
    await held;
    await route.fallback();
  };
  await page.route(ISLAND_SCRIPT, wait);
  await page.route("**/data/**", wait);
  return release;
}
