const OPEN_RULES = ["disallow: /data/next/", "allow: /"];
const BLOCKED_RULES = ["disallow: /"];

function parseRobots(robots) {
  const groups = [];
  const sitemaps = [];
  let open = false;
  for (const line of robots.split(/\r?\n/)) {
    const [, field, value] = line.replace(/#.*/, "").match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    const name = field?.toLowerCase();
    if (name === "sitemap") sitemaps.push(value);
    else if (name === "user-agent") {
      if (!open) groups.push({ agents: [], rules: [] });
      open = true;
      groups.at(-1).agents.push(value.toLowerCase());
    } else if (name === "allow" || name === "disallow") {
      open = false;
      groups.at(-1)?.rules.push(`${name}: ${value}`);
    }
  }
  return { groups, sitemaps };
}

export function robotsRules(robots, agent) {
  const { groups } = parseRobots(robots);
  const rulesOf = (token) => groups.filter((group) => group.agents.includes(token)).flatMap((group) => group.rules);
  const named = groups.some((group) => group.agents.includes(agent.toLowerCase()));
  return rulesOf(named ? agent.toLowerCase() : "*");
}

export function findRobotsFailures(robots, env) {
  const isProd = env === "prod";
  const { groups, sitemaps } = parseRobots(robots);
  const blocked = groups.flatMap((group) => group.agents).filter((agent) => agent !== "*");
  const expected = [
    ["*", isProd ? OPEN_RULES : BLOCKED_RULES],
    ...["Googlebot", "OAI-SearchBot", "Claude-User"].map((agent) => [agent, isProd ? OPEN_RULES : BLOCKED_RULES]),
    ...["GPTBot", "ClaudeBot", "CCBot", ...blocked].map((agent) => [agent, BLOCKED_RULES]),
  ];
  const failures = expected
    .filter(([agent, rules]) => robotsRules(robots, agent).join("\n") !== rules.join("\n"))
    .map(([agent, rules]) => `${env} robots.txt must give ${agent} exactly [${rules.join(", ")}], got [${robotsRules(robots, agent).join(", ")}]`);
  const wanted = isProd ? "https://kpopquiz.online/sitemap.xml" : "";
  if (sitemaps.join() !== wanted) failures.push(`${env} robots.txt must list ${wanted || "no sitemap"}, got ${sitemaps.join() || "none"}`);
  return failures;
}
