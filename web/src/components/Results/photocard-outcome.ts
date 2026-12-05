export function photocardOutcome(score: number, total: number, gaveUp: boolean): "giveUp" | "win" | "loss" | "partial" {
  if (gaveUp) return "giveUp";
  if (score === total) return "win";
  return score === 0 ? "loss" : "partial";
}
