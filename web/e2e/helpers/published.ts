import type { APIRequestContext } from "@playwright/test";
import { joinBaseUrl } from "../../src/lib/join-base-url";

/**
 * Whether the site serves `file` under data/. A static host answers a missing
 * file with 404, or with an HTML page where it rewrites unknown paths.
 */
export async function isPublished(request: APIRequestContext, baseURL: string, file: string): Promise<boolean> {
  const response = await request.get(joinBaseUrl(baseURL, `/data/${file}`));
  return response.ok() && !(response.headers()["content-type"] ?? "").startsWith("text/html");
}
