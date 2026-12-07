import {
  isTimelinePuzzle,
  type TimelinePuzzle,
} from "../lib/quiz-types";
import { loadArchiveBoard } from "./archive-loader";
import { dailyReferenceDate, loadDailyBoard } from "./daily-artifact";

export class TimelineArtifactError extends Error {
  constructor(public readonly kind: "missing" | "invalid") {
    super(`Timeline artifact ${kind}`);
  }
}

export function loadTimelinePuzzle(
  baseUrl?: string,
  today: string = dailyReferenceDate(),
): Promise<TimelinePuzzle> {
  return loadDailyBoard({
    filename: "timeline.daily.json",
    guard: isTimelinePuzzle,
    ErrorType: TimelineArtifactError,
    baseUrl,
    today,
    cacheBust: true,
  });
}

/** Dated board of an archived day (`timeline.<date>.json`). */
export function loadTimelineArchivePuzzle(date: string, baseUrl?: string): Promise<TimelinePuzzle> {
  return loadArchiveBoard("timeline", date, isTimelinePuzzle, TimelineArtifactError, baseUrl);
}
