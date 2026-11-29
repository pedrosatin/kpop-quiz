/**
 * Reading of a finished Quiz by correct-answer band. Thresholds come from a
 * 10-question round (0–3, 4–6, 7–9, 10) and scale when the total differs.
 */

export type QuizScoreBand = "low" | "mid" | "high" | "perfect";

/** Band for `correct` hits out of `total` questions. */
export function quizScoreBand(correct: number, total: number): QuizScoreBand {
  if (total <= 0) return "low";
  const hits = Math.max(0, Math.min(Math.trunc(correct), Math.trunc(total)));
  const lowMax = Math.floor((3 * total) / 10);
  const midMax = Math.floor((6 * total) / 10);
  const highMax = Math.floor((9 * total) / 10);
  if (hits <= lowMax) return "low";
  if (hits <= midMax) return "mid";
  if (hits <= highMax) return "high";
  return "perfect";
}
