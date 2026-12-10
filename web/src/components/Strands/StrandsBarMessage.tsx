import type {  Messages  } from "../../i18n/catalog-types";
import type { TrailCheck } from "./types";

interface StrandsBarMessageProps {
  t: Messages["strands"];
  activeLetters: string;
  lastCheck: TrailCheck | null;
  wordName: (key: string) => string;
  foundCount: number;
  totalWords: number;
}

function verdictText(
  check: TrailCheck,
  t: Messages["strands"],
  wordName: (key: string) => string,
  foundCount: number,
  totalWords: number,
): string {
  switch (check.kind) {
    case "found":
      return check.isSpangram
        ? t.spangramFeedback(wordName(check.wordKey), foundCount, totalWords)
        : t.foundFeedback(wordName(check.wordKey), foundCount, totalWords);
    case "repeat":
      return t.repeatFeedback(wordName(check.wordKey));
    case "miss":
      return t.missFeedback(check.letters);
    case "too-short":
      return t.tooShortFeedback;
    case "cancelled":
      return t.cancelFeedback;
  }
}

/** Green for a word found, red for letters that are no word; the rest stays neutral. */
export function barTone(lastCheck: TrailCheck | null): string {
  if (lastCheck?.kind === "found") return " is-correct";
  if (lastCheck?.kind === "miss") return " is-incorrect";
  return "";
}

/**
 * The bar's tone class: neutral while a trail is under way and once the
 * game ends (completion uses `is-complete` instead), otherwise the tone of
 * the last verdict.
 */
export function actionBarTone(completed: boolean, lastCheck: TrailCheck | null, selecting: boolean): string {
  if (completed || selecting) return "";
  return barTone(lastCheck);
}

/**
 * One message at a time, in two reserved lines: the trail in progress,
 * then the verdict of the last trail, then the instructions. A new key per
 * verdict replaces the paragraph, so the same verdict twice is announced twice.
 */
export function StrandsBarMessage({
  t,
  activeLetters,
  lastCheck,
  wordName,
  foundCount,
  totalWords,
}: StrandsBarMessageProps) {
  if (activeLetters.length > 0) {
    return (
      <p class="word-search-selection">
        <span class="selection-letters">{t.pathHint(activeLetters)}</span>
        <span class="visually-hidden"> {t.lettersCount(activeLetters.length)}</span>
      </p>
    );
  }
  if (lastCheck) {
    return (
      <p key={lastCheck.n} class="game-actions-title">
        {verdictText(lastCheck, t, wordName, foundCount, totalWords)}
      </p>
    );
  }
  return <p class="game-actions-hint">{t.selectionHint}</p>;
}
