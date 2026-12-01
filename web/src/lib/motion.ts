const SUCCESS_VIBRATE_MS = 15;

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

export function vibrateOnSuccess(): void {
  if (prefersReducedMotion()) return;
  const vibrate =
    typeof navigator !== "undefined" && typeof navigator.vibrate === "function"
      ? navigator.vibrate.bind(navigator)
      : null;
  if (!vibrate) return;
  try {
    vibrate(SUCCESS_VIBRATE_MS);
  } catch {
  }
}
