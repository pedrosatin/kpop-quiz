import { SEO_PROD_ORIGIN } from "./seo-routes";

export const TRAINING_CRAWLERS = [
  "Amazonbot",
  "Applebot-Extended",
  "Bytespider",
  "CCBot",
  "ClaudeBot",
  "Diffbot",
  "Google-Extended",
  "GPTBot",
  "omgili",
  "anthropic-ai",
  "Claude-Web",
  "cohere-ai",
  "MistralAI-Training",
  "meta-externalagent",
  "GoogleOther",
  "Baiduspider",
  "PetalBot",
  "AwarioSmartBot",
  "AwarioRssBot",
  "Google-CloudVertexBot",
  "QualifiedBot",
  "Cotoyogi",
  "ICC-Crawler",
  "atlassian-bot",
  "FishBot",
  "BorderxBot",
  "NavuBot",
  "SemrushBot-SWA",
  "WARDBot",
  "magpie-crawler",
  "KimiBot",
  "CitibotSiteCrawler",
] as const;

export function buildRobotsTxt(isStaging: boolean): string {
  if (isStaging) return "User-agent: *\nDisallow: /\n";
  return [
    "User-agent: *\nContent-Signal: search=yes,ai-train=no,use=reference\nDisallow: /data/next/\nAllow: /",
    ...TRAINING_CRAWLERS.map((agent) => `User-agent: ${agent}\nDisallow: /`),
    `Sitemap: ${SEO_PROD_ORIGIN}/sitemap.xml\n`,
  ].join("\n\n");
}
