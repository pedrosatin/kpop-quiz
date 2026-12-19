import blockedCrawlers from "../data/blocked-crawlers.json";
import { SEO_PROD_ORIGIN } from "./seo-routes";

export function buildRobotsTxt(isStaging: boolean): string {
  if (isStaging) return "User-agent: *\nDisallow: /\n";
  return [
    "User-agent: *\nContent-Signal: search=yes,ai-train=no,use=reference\nDisallow: /data/next/\nAllow: /",
    ...blockedCrawlers.map((agent) => `User-agent: ${agent}\nDisallow: /`),
    `Sitemap: ${SEO_PROD_ORIGIN}/sitemap.xml\n`,
  ].join("\n\n");
}
