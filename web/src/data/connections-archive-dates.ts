import { listArchiveDates } from "./archive-dates";

/**
 * Days of the Connections archive the build publishes, newest first: one per
 * dated board in `public/data` (`connections.<date>.json`). Build-time only.
 */
export function listConnectionsArchiveDates(dataDir?: string): string[] {
  return listArchiveDates("connections", dataDir);
}
