import { readdirSync } from "node:fs";
import { join } from "node:path";
import { connectionsArchiveDates } from "../lib/connections-archive";

/**
 * Days of the Connections archive the build publishes, newest first: one per
 * dated board in `public/data` (`connections.<date>.json`). Build-time only.
 */
export function listConnectionsArchiveDates(dataDir: string = join(process.cwd(), "public", "data")): string[] {
  return connectionsArchiveDates(readdirSync(dataDir));
}
