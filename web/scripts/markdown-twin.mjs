import { decodeEntities, gameAboutHtml, textOf } from "./html-text.mjs";

const PROD_ORIGIN = "https://kpopquiz.online";

function squash(text) {
  return text.replaceAll("\u2011", "-").replace(/\s+/g, "");
}

function footerSources(html) {
  return html.match(/<footer\b[^>]*>([\s\S]*?)<a\b[^>]*href="[^"]*\/(?:privacidade|privacy)\/"/)?.[1] ?? null;
}

function staticRegions(html) {
  const intro = html.match(/<section\b[^>]*class="intro\b[\s\S]*?<\/section>/)?.[0] ?? null;
  const overview = html.match(/<section\b[^>]*class="platform-overview"[\s\S]*?<\/section>/)?.[0] ?? null;
  const groupBody = html.match(/data-testid="group-page-body"[^>]*>([\s\S]*?)<\/article>/)?.[1];
  if (groupBody) return [intro, groupBody, footerSources(html)];
  if (html.includes('data-testid="home-hub"')) return [overview, footerSources(html)];
  return [intro, gameAboutHtml(html), overview, footerSources(html)];
}

function publicUrl(href, sitePaths) {
  const url = decodeEntities(href);
  if (url.startsWith("https://")) return url;
  const path = sitePaths.find((candidate) => url.endsWith(candidate));
  return path ? `${PROD_ORIGIN}${path}` : url;
}

export function findMarkdownTwinFailures(html, markdown, sitePaths) {
  const regions = staticRegions(html);
  if (regions.includes(null)) return ["the page lacks a static region to compare (intro, text, games or footer sources)"];
  const staticHtml = regions.join("\n").replace(/<astro-island\b[\s\S]*?<\/astro-island>/g, " ");
  const texts = [...staticHtml.matchAll(/<(h1|h2|h3|p|li|summary)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((match) => textOf(match[2]));
  texts.push(textOf(footerSources(html)).replace(/\s*·$/, ""));
  const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/);
  if (h1) texts.push(textOf(h1[1]));

  const linked = squash(markdown.replaceAll("**", ""));
  const plain = squash(markdown.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replaceAll("**", ""));
  const failures = texts
    .filter((text) => !plain.includes(squash(text)))
    .map((text) => `lost the text "${text.slice(0, 80)}"`);
  for (const [, href, label] of staticHtml.matchAll(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)) {
    const url = publicUrl(href, sitePaths);
    if (!linked.includes(squash(`[${textOf(label)}](${url})`))) failures.push(`lost the link "${textOf(label)}" to ${url}`);
  }
  return failures;
}
