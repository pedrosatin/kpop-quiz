import type { Locale, PlayMode } from "../../lib/quiz-types";
import type {  Messages  } from "../../i18n/catalog-types";
import { seoShareUrl } from "../../lib/seo-routes";
import { withShareUrl } from "./share-text";

export interface GenerateShareTextParams {
  correctCount: number;
  totalQuestions: number;
  results: boolean[];
  playMode: PlayMode;
  cluesUsedCount: number;
  elapsedSeconds: number;
  messages: Messages;
  locale: Locale;
  dailyDate?: string | null | undefined;
  /** Overrides the default home-quiz share URL (used by group landing pages). */
  shareUrl?: string | undefined;
}

export function formatDuration(seconds: number): string {
  const totalSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(totalSeconds / 60);
  const remainingSeconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remainingSeconds).padStart(2, "0")}`;
}

export function formatSquares(results: boolean[]): string {
  if (results.length === 0) return "";
  const blocks: string[] = [];
  for (let i = 0; i < results.length; i += 5) {
    blocks.push(
      results
        .slice(i, i + 5)
        .map((r) => (r ? "■" : "□"))
        .join("")
    );
  }
  return blocks.join(" ");
}

export function generateShareText({
  correctCount,
  totalQuestions,
  results,
  playMode,
  cluesUsedCount,
  elapsedSeconds,
  messages,
  locale,
  dailyDate,
  shareUrl,
}: GenerateShareTextParams): string {
  const header = dailyDate
    ? messages.shareDailyHeader(dailyDate, correctCount, totalQuestions)
    : `K-pop Quiz ${correctCount}/${totalQuestions}`;
  const squares = formatSquares(results);
  const details = `${messages.difficultyName(playMode)} · ${messages.shareHints(cluesUsedCount)} · ${formatDuration(elapsedSeconds)}`;
  return withShareUrl(`${header}\n${squares}\n${details}`, shareUrl ?? seoShareUrl("quiz", locale));
}
