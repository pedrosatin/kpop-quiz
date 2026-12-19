import blockedCrawlers from "../src/data/blocked-crawlers.json" with { type: "json" };

const OPEN_RULES = ["allow: /", "content-signal: search=yes,ai-train=no,use=reference", "disallow: /data/next/"];
const CLOSED_RULES = ["disallow: /"];

function parseRobots(robots) {
  const rulesByAgent = new Map();
  const sitemaps = [];
  let agents = [];
  let inRules = false;
  for (const line of robots.split(/\r?\n/)) {
    const [, field, value] = line.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    const name = field?.toLowerCase();
    if (name === "sitemap") sitemaps.push(value);
    else if (name === "user-agent") {
      const agent = value.toLowerCase();
      agents = inRules ? [agent] : [...agents, agent];
      inRules = false;
      if (!rulesByAgent.has(agent)) rulesByAgent.set(agent, []);
    } else if (name) {
      inRules = true;
      for (const agent of agents) rulesByAgent.get(agent).push(`${name}: ${value}`);
    }
  }
  return { rulesByAgent, sitemaps };
}

export function robotsRules(robots, agent) {
  const { rulesByAgent } = parseRobots(robots);
  return (rulesByAgent.get(agent.toLowerCase()) ?? rulesByAgent.get("*") ?? []).toSorted();
}

function describeRules(rules) {
  return rules ? `[${rules.toSorted().join(", ")}]` : "no group";
}

export function findRobotsFailures(robots, env) {
  const isProd = env === "prod";
  const { rulesByAgent, sitemaps } = parseRobots(robots);
  const expected = new Map([["*", isProd ? OPEN_RULES : CLOSED_RULES]]);
  if (isProd) for (const agent of blockedCrawlers) expected.set(agent.toLowerCase(), CLOSED_RULES);
  const failures = [...new Set([...expected.keys(), ...rulesByAgent.keys()])]
    .map((agent) => ({ agent, want: describeRules(expected.get(agent)), got: describeRules(rulesByAgent.get(agent)) }))
    .filter(({ want, got }) => want !== got)
    .map(({ agent, want, got }) => `${env} robots.txt must have ${want} for ${agent}, got ${got}`);
  const sitemap = isProd ? "https://kpopquiz.online/sitemap.xml" : "";
  if (sitemaps.join() !== sitemap) failures.push(`${env} robots.txt must list ${sitemap || "no sitemap"}, got ${sitemaps.join() || "none"}`);
  return failures;
}
