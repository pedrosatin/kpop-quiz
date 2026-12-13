import { afterEach, describe, expect, it, vi } from "vitest";
import {
  prefersReducedMotion,
  vibrateOnSuccess,
} from "./motion";

describe("motion helpers", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("detects prefers-reduced-motion: reduce via matchMedia", () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
        media: query,
        addEventListener: vi.fn<MediaQueryList["addEventListener"]>(),
        removeEventListener: vi.fn<MediaQueryList["removeEventListener"]>(),
      })),
    );
    expect(prefersReducedMotion()).toBe(true);
  });

  it("treats missing matchMedia as motion allowed", () => {
    vi.stubGlobal("matchMedia", undefined);
    expect(prefersReducedMotion()).toBe(false);
  });

  it("vibrates when supported and reduced motion is off", () => {
    const vibrate = vi.fn<Navigator["vibrate"]>(() => true);
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
    vi.stubGlobal("navigator", { vibrate });
    vibrateOnSuccess();
    expect(vibrate).toHaveBeenCalledWith(15);
  });

  it("skips vibrate when prefers-reduced-motion is active", () => {
    const vibrate = vi.fn<Navigator["vibrate"]>(() => true);
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({
        matches: query === "(prefers-reduced-motion: reduce)",
      })),
    );
    vi.stubGlobal("navigator", { vibrate });
    vibrateOnSuccess();
    expect(vibrate).not.toHaveBeenCalled();
  });

  it("skips vibrate when navigator.vibrate is absent", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
    vi.stubGlobal("navigator", {});
    expect(() => vibrateOnSuccess()).not.toThrow();
  });

  it("swallows vibrate failures without throwing", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: false })));
    vi.stubGlobal("navigator", {
      vibrate: vi.fn<Navigator["vibrate"]>(() => {
        throw new Error("blocked");
      }),
    });
    expect(() => vibrateOnSuccess()).not.toThrow();
  });
});
