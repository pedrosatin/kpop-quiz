import { describe, expect, it } from "vitest";
import { findRobotsFailures, robotsAllows } from "../../scripts/robots-rules.mjs";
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
const PAGES = ["/pt-br/", "/en/guess/", "/llms.txt", "/llms/en-guess.md", "/data/manifest.json"];

const production = await (await GET({} as Parameters<typeof GET>[0])).text();

describe("robots.txt", () => {
  it.each(BLOCKED_AGENTS)("blocks the training crawler %s everywhere", (agent) => {
    for (const path of [...PAGES, "/data/next/"]) expect(robotsAllows(production, agent, path), path).toBe(false);
  });

  it.each(SEARCH_AND_USER_AGENTS)("lets %s read the pages but not tomorrow's answers", (agent) => {
    for (const path of PAGES) expect(robotsAllows(production, agent, path), path).toBe(true);
    expect(robotsAllows(production, agent, "/data/next/quiz.json")).toBe(false);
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

describe("robotsAllows", () => {
  it("prefers the agent's own group, then the longest rule, then Allow", () => {
    const robots = "User-agent: *\nDisallow: /a/\nAllow: /a/b/\n\nUser-agent: One\nUser-agent: Two\nDisallow: /x\nAllow: /x\n";
    expect(robotsAllows(robots, "Other", "/a/")).toBe(false);
    expect(robotsAllows(robots, "Other", "/a/b/c")).toBe(true);
    expect(robotsAllows(robots, "two", "/a/")).toBe(true);
    expect(robotsAllows(robots, "One", "/x")).toBe(true);
  });
});

describe("findRobotsFailures", () => {
  it("accepts the generated files", () => {
    expect(findRobotsFailures(production, "prod")).toEqual([]);
    expect(findRobotsFailures(buildRobotsTxt(true), "staging")).toEqual([]);
  });

  it.each([
    ["a training crawler let back in", "User-agent: GPTBot", "User-agent: Other", "prod robots.txt must block GPTBot on /en/"],
    ["game data closed to search", "Disallow: /data/next/", "Disallow: /data/", "prod robots.txt must allow Googlebot on /data/"],
    ["tomorrow's answers open", "Disallow: /data/next/\n", "", "prod robots.txt must block Googlebot on /data/next/"],
    ["the sitemap line gone", "Sitemap:", "Map:", "prod robots.txt must reference the sitemap"],
  ])("reports %s", (_, from, to, failure) => {
    expect(findRobotsFailures(production.replace(from, to), "prod")).toContain(failure);
  });

  it("reports the production file published to staging", () => {
    expect(findRobotsFailures(production, "staging")).toHaveLength(2);
  });
});
