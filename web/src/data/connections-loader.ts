import {
  isConnectionsPuzzle,
  type ConnectionsPuzzle,
} from "../lib/quiz-types";
import { dailyReferenceDate, loadDailyBoard } from "./daily-artifact";
import { loadArchiveBoard } from "./archive-loader";

export class ConnectionsArtifactError extends Error {
  constructor(public readonly kind: "missing" | "invalid") {
    super(`Connections artifact ${kind}`);
  }
}

export function loadConnectionsPuzzle(
  baseUrl?: string,
  today: string = dailyReferenceDate(),
): Promise<ConnectionsPuzzle> {
  return loadDailyBoard({
    filename: "connections.daily.json",
    guard: isConnectionsPuzzle,
    ErrorType: ConnectionsArtifactError,
    baseUrl,
    today,
  });
}

/**
 * The dated board of an archived day (`connections.<date>.json`). Missing
 * when the host has no such file; invalid when it is not a board of that date.
 */
export function loadConnectionsArchivePuzzle(date: string, baseUrl?: string): Promise<ConnectionsPuzzle> {
  return loadArchiveBoard("connections", date, isConnectionsPuzzle, ConnectionsArtifactError, baseUrl);
}
