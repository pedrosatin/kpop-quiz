function parseGroups(robots) {
  const groups = [];
  let group;
  for (const line of robots.split("\n")) {
    const [, field, value] = line.match(/^\s*([\w-]+)\s*:\s*(.*?)\s*$/) ?? [];
    const name = field?.toLowerCase();
    if (name === "user-agent") {
      if (!group || group.rules.length > 0) groups.push((group = { agents: [], rules: [] }));
      group.agents.push(value.toLowerCase());
    } else if ((name === "allow" || name === "disallow") && value) {
      group?.rules.push({ allow: name === "allow", path: value });
    }
  }
  return groups;
}

export function robotsAllows(robots, agent, path) {
  const groups = parseGroups(robots);
  const own = groups.filter((group) => group.agents.includes(agent.toLowerCase()));
  const applied = own.length > 0 ? own : groups.filter((group) => group.agents.includes("*"));
  const [rule] = applied
    .flatMap((group) => group.rules)
    .filter((candidate) => path.startsWith(candidate.path))
    .sort((a, b) => b.path.length - a.path.length || Number(b.allow) - Number(a.allow));
  return rule?.allow ?? true;
}

const PROD_RULES = [
  ...["Googlebot", "OAI-SearchBot", "Claude-User"].flatMap((agent) => [
    { agent, path: "/en/", allowed: true },
    { agent, path: "/data/", allowed: true },
    { agent, path: "/data/next/", allowed: false },
  ]),
  ...["GPTBot", "ClaudeBot", "CCBot"].map((agent) => ({ agent, path: "/en/", allowed: false })),
];
const STAGING_RULES = [{ agent: "Googlebot", path: "/", allowed: false }];

export function findRobotsFailures(robots, env) {
  const isProd = env === "prod";
  const failures = (isProd ? PROD_RULES : STAGING_RULES)
    .filter(({ agent, path, allowed }) => robotsAllows(robots, agent, path) !== allowed)
    .map(({ agent, path, allowed }) => `${env} robots.txt must ${allowed ? "allow" : "block"} ${agent} on ${path}`);
  if (robots.includes("Sitemap: https://kpopquiz.online/sitemap.xml") !== isProd) {
    failures.push(`${env} robots.txt must ${isProd ? "" : "not "}reference the sitemap`);
  }
  return failures;
}
