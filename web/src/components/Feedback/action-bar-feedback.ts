export function actionBarFeedback(barClass: string, finished: boolean): "correct" | "incorrect" | undefined {
  if (finished) return undefined;
  if (barClass === " is-correct") return "correct";
  if (barClass === " is-incorrect") return "incorrect";
  return undefined;
}
