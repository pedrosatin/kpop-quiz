import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { decodeEntities, gameAboutHtml, textOf } from "./html-text.mjs";

const PROD_ORIGIN = "https://kpopquiz.online";
const MARKDOWN_LINK_RE = /<link\b[^>]*type="text\/markdown"[^>]*>/g;
const MARKDOWN_ONLY_LINE = /^(?:---$|Canonical: |Also in Portuguese: |Também em inglês: )/;

function squash(text) {
  return text.replaceAll("\u2011", "-").replace(/\s+/g, "");
}

function footerSources(html) {
  const sources = html.match(/<footer\b[^>]*>\s*<p\b[^>]*>([\s\S]*?)<a\b[^>]*href="[^"]*\/(?:privacidade|privacy)\/"/)?.[1];
  return sources ? `<p>${sources.replace(/\s*·\s*$/, "")}</p>` : null;
}

function staticRegions(html) {
  const intro = html.match(/<section\b[^>]*class="intro\b[\s\S]*?<\/section>/)?.[0] ?? null;
  const overview = html.match(/<section\b[^>]*class="platform-overview"[\s\S]*?<\/section>/)?.[0] ?? null;
  const groupBody = html.match(/data-testid="group-page-body"[^>]*>([\s\S]*?)<\/article>/)?.[1];
  if (groupBody) return [intro, groupBody, footerSources(html)];
  if (html.includes('data-testid="home-hub"')) {
    return [html.match(/<h1\b[\s\S]*?<\/h1>/)?.[0] ?? null, overview, footerSources(html)];
  }
  return [intro, gameAboutHtml(html), overview, footerSources(html)];
}

function publicUrl(href, base) {
  const url = decodeEntities(href);
  return url.startsWith(`${base}/`) ? `${PROD_ORIGIN}${url.slice(base.length)}` : url;
}

function htmlBlocks(html, base) {
  return [...html.matchAll(/<(h1|h2|h3|p|li|summary)\b[^>]*>([\s\S]*?)<\/\1>/g)].map(([, , content]) =>
    textOf(
      content.replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g, (_, href, label) => `[${textOf(label)}](${publicUrl(href, base)})`),
    ),
  );
}

export function compareMarkdownTwin(html, markdown) {
  const regions = staticRegions(html);
  if (regions.includes(null)) return ["the page lacks a static region to compare (intro, text, games or footer sources)"];
  const base = html.match(/href="([^"]*)\/favicon\.svg"/)?.[1] ?? "";
  const staticHtml = regions.join("\n").replace(/<astro-island\b[\s\S]*?<\/astro-island>/g, " ");
  const lines = markdown
    .split("\n")
    .filter((line) => line.trim() !== "" && !MARKDOWN_ONLY_LINE.test(line))
    .map((line) => line.replace(/^(?:#+|-|\d+\.) /, "").replaceAll("**", ""));
  const unmatched = lines.map(squash);
  const failures = [];
  for (const block of htmlBlocks(staticHtml, base)) {
    const index = unmatched.indexOf(squash(block));
    if (index < 0) failures.push(`lost "${block.slice(0, 160)}"`);
    else unmatched[index] = null;
  }
  const pageText = squash(textOf(html.replace(/<script\b[\s\S]*?<\/script\b[^>]*>/gi, " ")));
  for (const [index, line] of unmatched.entries()) {
    if (line !== null && !pageText.includes(line)) failures.push(`has a line the page does not show: "${lines[index].slice(0, 160)}"`);
  }
  return failures;
}

function markdownLinks(html) {
  return [...html.matchAll(MARKDOWN_LINK_RE)].map(([tag]) => tag.match(/href="([^"]*)"/)?.[1]);
}

function routeFailures(dist, routePath, html) {
  const segments = routePath.split("/").filter(Boolean);
  const file = `llms/${segments.length > 1 ? segments.join("-") : `${segments[0]}-quiz`}.md`;
  const links = markdownLinks(html);
  if (links.length !== 1 || links[0] !== `${PROD_ORIGIN}/${file}`) {
    return [`dist${routePath} must have exactly one text/markdown link, to /${file}, got ${JSON.stringify(links)}`];
  }
  if (!existsSync(join(dist, file))) return [`dist${routePath} links ${file}, which is missing from the build`];
  return compareMarkdownTwin(html, readFileSync(join(dist, file), "utf-8")).map((issue) => `${file} against dist${routePath}: ${issue}`);
}

export function findMarkdownTwinFailures(dist, routePaths) {
  const routeByFile = new Map(routePaths.map((path) => [join(...path.split("/").filter(Boolean), "index.html"), path]));
  return readdirSync(dist, { recursive: true })
    .filter((name) => name.endsWith(".html"))
    .flatMap((name) => {
      const html = readFileSync(join(dist, name), "utf-8");
      const routePath = routeByFile.get(name);
      if (routePath) return routeFailures(dist, routePath, html);
      return markdownLinks(html).length > 0 ? [`${join("dist", name)} must not link a text/markdown alternate`] : [];
    });
}
