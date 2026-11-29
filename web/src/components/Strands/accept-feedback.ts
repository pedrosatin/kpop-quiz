/** Duration of the accept flash on letters; matches `--duration-feedback`. */
export const STRANDS_ACCEPT_FLASH_MS = 180;

export const STRANDS_ACCEPT_VIBRATE_MS = 15;

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Vibrates briefly on accept when supported and reduced motion is off. */
export function vibrateOnAccept(): void {
  if (prefersReducedMotion()) return;
  const vibrate =
    typeof navigator !== "undefined" && typeof navigator.vibrate === "function"
      ? navigator.vibrate.bind(navigator)
      : null;
  if (!vibrate) return;
  try {
    vibrate(STRANDS_ACCEPT_VIBRATE_MS);
  } catch {
  }
}
