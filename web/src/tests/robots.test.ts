import { describe, expect, it } from "vitest";
import { findRobotsFailures, robotsRules } from "../../scripts/robots-rules.mjs";
import { buildRobotsTxt } from "../lib/robots";
import { GET } from "../pages/robots.txt";

const BLOCKED_AGENTS = [
  "Amazonbot", "Applebot-Extended", "Bytespider", "CCBot", "ClaudeBot", "Diffbot", "Google-Extended", "GPTBot",
  "omgili", "anthropic-ai", "Claude-Web", "cohere-ai", "MistralAI-Training", "meta-externalagent", "GoogleOther",
  "Baiduspider", "PetalBot", "AwarioSmartBot", "AwarioRssBot", "Google-CloudVertexBot", "QualifiedBot", "Cotoyogi",
  "ICC-Crawler", "atlassian-bot", "FishBot", "BorderxBot", "NavuBot", "SemrushBot-SWA", "WARDBot", "magpie-crawler",
  "KimiBot", "CitibotSiteCrawler",
];
const SEARCH_AND_USER_AGENTS = [
  "Googlebot", "Bingbot", "Applebot", "DuckDuckBot", "OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User",
  "PerplexityBot", "Perplexity-User", "MistralAI-User", "facebookexternalhit", "Twitterbot",
];
const production = await (await GET({} as Parameters<typeof GET>[0])).text();

describe("robots.txt", () => {
  it.each(BLOCKED_AGENTS)("blocks the training crawler %s everywhere", (agent) => {
    expect(robotsRules(production, agent)).toEqual(["disallow: /"]);
  });

  it.each(SEARCH_AND_USER_AGENTS)("lets %s read the site except tomorrow's answers", (agent) => {
    expect(robotsRules(production, agent)).toEqual(["allow: /", "content-signal: search=yes,ai-train=no,use=reference", "disallow: /data/next/"]);
  });

  it("names each agent in a single group", () => {
    const agents = [...production.matchAll(/(?<=^User-agent: ).+$/gm)].map(([agent]) => agent.toLowerCase());
    expect(agents.toSorted()).toEqual(["*", ...BLOCKED_AGENTS.map((agent) => agent.toLowerCase())].toSorted());
  });

  it("declares the content signals and the sitemap", () => {
    expect(production).toContain("User-agent: *\nContent-Signal: search=yes,ai-train=no,use=reference\n");
    expect(production).toMatch(/\n\nSitemap: https:\/\/kpopquiz\.online\/sitemap\.xml\n$/);
  });

  it("closes staging to every crawler", () => {
    expect(buildRobotsTxt(true)).toBe("User-agent: *\nDisallow: /\n");
  });
});

describe("robotsRules", () => {
  it("prefers the agent's own groups, joins repeated ones and skips comments", () => {
    const robots = "User-agent: *\nDisallow: /a/ # why\n\nUser-agent: One\nUser-agent: Two\nDisallow: /x\n\nUser-agent: two\nAllow: /y\n";
    expect(robotsRules(robots, "Other")).toEqual(["disallow: /a/"]);
    expect(robotsRules(robots, "One")).toEqual(["disallow: /x"]);
    expect(robotsRules(robots, "Two")).toEqual(["allow: /y", "disallow: /x"]);
  });
});

describe("findRobotsFailures", () => {
  const staging = buildRobotsTxt(true);

  it("accepts the generated files, whatever the order of the rules", () => {
    expect(findRobotsFailures(production, "prod")).toEqual([]);
    expect(findRobotsFailures(production.replace("Disallow: /data/next/\nAllow: /\n", "Allow: /\nDisallow: /data/next/\n"), "prod")).toEqual([]);
    expect(findRobotsFailures(staging, "staging")).toEqual([]);
  });

  it.each([
    ["a training crawler let back in", production.replace("User-agent: GPTBot", "User-agent: Other")],
    ["a listed crawler allowed on one path", production.replace("User-agent: CCBot\n", "User-agent: CCBot\nAllow: /en/\n")],
    ["a search crawler added to the blocked ones", production.replace("Sitemap:", "User-agent: Googlebot\nDisallow: /\n\nSitemap:")],
    ["a search crawler in the place of a listed one", production.replace("User-agent: Amazonbot", "User-agent: Bingbot")],
    ["training allowed by the content signal", production.replace("ai-train=no", "ai-train=yes")],
    ["a crawl delay", production.replace("Allow: /\n", "Allow: /\nCrawl-delay: 60\n")],
    ["game data closed to everyone", production.replace("/data/next/", "/data/")],
    ["tomorrow's answers open", production.replace("Disallow: /data/next/\n", "")],
    ["a page closed by path", production.replace("Allow: /\n", "Allow: /\nDisallow: /pt-br/guess/\n")],
    ["pages closed by wildcard", production.replace("Allow: /\n", "Allow: /\nDisallow: /en/*\n")],
    ["a second group for everyone", `${production}\nUser-agent: *\nDisallow: /*$\n`],
    ["the sitemap line gone", production.replace("Sitemap:", "Map:")],
    ["another sitemap", production.replace("kpopquiz.online/sitemap", "example.com/sitemap")],
  ])("reports %s in production", (_, robots) => {
    expect(robots).not.toBe(production);
    expect(findRobotsFailures(robots, "prod")).not.toEqual([]);
  });

  it.each([
    ["the production file", production],
    ["a block for Googlebot only", "User-agent: Googlebot\nDisallow: /\n"],
    ["any sitemap", `${staging}Sitemap: https://example.com/sitemap.xml\n`],
  ])("reports %s in staging", (_, robots) => {
    expect(findRobotsFailures(robots, "staging")).not.toEqual([]);
  });
});
