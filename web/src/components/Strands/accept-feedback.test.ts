import { afterEach, describe, expect, it, vi } from "vitest";
import {
  prefersReducedMotion,
  STRANDS_ACCEPT_FLASH_MS,
  STRANDS_ACCEPT_VIBRATE_MS,
  vibrateOnAccept,
} from "./accept-feedback";

describe("accept-feedback helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("keeps the flash at or under 300 ms for clickable cells", () => {
    expect(STRANDS_ACCEPT_FLASH_MS).toBeLessThanOrEqual(300);
    expect(STRANDS_ACCEPT_FLASH_MS).toBe(180);
  });

  it("detects prefers-reduced-motion: reduce via matchMedia", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
    expect(prefersReducedMotion()).toBe(true);
  });

  it("treats missing matchMedia as motion allowed", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(prefersReducedMotion()).toBe(false);
  });

  it("vibrates when supported and reduced motion is off", () => {
    const vibrate = vi.fn(() => true);
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
    vi.stubGlobal("navigator", { vibrate });
    vibrateOnAccept();
    expect(vibrate).toHaveBeenCalledWith(STRANDS_ACCEPT_VIBRATE_MS);
  });

  it("skips vibrate when prefers-reduced-motion is active", () => {
    const vibrate = vi.fn(() => true);
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
      })),
    );
    vi.stubGlobal("navigator", { vibrate });
    vibrateOnAccept();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("skips vibrate when navigator.vibrate is absent", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
    vi.stubGlobal("navigator", {});
    expect(() => vibrateOnAccept()).not.toThrow();
  });

  it("swallows vibrate failures without throwing", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
    vi.stubGlobal("navigator", {
      vibrate: vi.fn(() => {
        throw new Error("blocked");
      }),
    });
    expect(() => vibrateOnAccept()).not.toThrow();
  });
});
