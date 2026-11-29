import { readdirSync } from "node:fs";
import { join } from "node:path";
import { archiveDates, type ArchiveGame } from "../lib/daily-archive";

/**
 * Days of a game's archive the build publishes, newest first: one per dated
 * board in `public/data` (`<prefix>.<date>.json`). Build-time only.
 */
export function listArchiveDates(
  game: ArchiveGame,
  dataDir: string = join(process.cwd(), "public", "data"),
): string[] {
  return archiveDates(game, readdirSync(dataDir));
}
