import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { findLocaleIsolationFailures } from "./locale-isolation.mjs";

const PROD_ORIGIN = "https://kpopquiz.online";
const OG_WIDTH = 1200;
const OG_HEIGHT = 630;

const EXPECTED_PATHS = [
  "/pt-br/",
  "/pt-br/grid/",
  "/pt-br/conexoes/",
  "/pt-br/adivinhe/",
  "/pt-br/caca-palavras/",
  "/pt-br/mapa/",
  "/pt-br/linha-do-tempo/",
  "/pt-br/codigo/",
  "/pt-br/cruzadinha/",
  "/pt-br/palavras-conectadas/",
  "/pt-br/stray-kids/",
  "/en/",
  "/en/grid/",
  "/en/connections/",
  "/en/guess/",
  "/en/word-search/",
  "/en/map/",
  "/en/timeline/",
  "/en/code/",
  "/en/crossword/",
  "/en/strands/",
  "/en/stray-kids/",
];

const EXPECTED_LLMS = [
  "pt-br-quiz.md",
  "pt-br-grid.md",
  "pt-br-conexoes.md",
  "pt-br-adivinhe.md",
  "pt-br-caca-palavras.md",
  "pt-br-mapa.md",
  "pt-br-linha-do-tempo.md",
  "pt-br-codigo.md",
  "pt-br-cruzadinha.md",
  "pt-br-palavras-conectadas.md",
  "pt-br-stray-kids.md",
  "en-quiz.md",
  "en-grid.md",
  "en-connections.md",
  "en-guess.md",
  "en-word-search.md",
  "en-map.md",
  "en-timeline.md",
  "en-code.md",
  "en-crossword.md",
  "en-strands.md",
  "en-stray-kids.md",
];

const ARCHIVE_PATHS = [
  "/pt-br/grid/arquivo/",
  "/en/grid/archive/",
  "/pt-br/conexoes/arquivo/",
  "/en/connections/archive/",
  "/pt-br/adivinhe/arquivo/",
  "/en/guess/archive/",
  "/pt-br/caca-palavras/arquivo/",
  "/en/word-search/archive/",
  "/pt-br/linha-do-tempo/arquivo/",
  "/en/timeline/archive/",
  "/pt-br/codigo/arquivo/",
  "/en/code/archive/",
  "/pt-br/cruzadinha/arquivo/",
  "/en/crossword/archive/",
  "/pt-br/palavras-conectadas/arquivo/",
  "/en/strands/archive/",
];
const SITEMAP_PATHS = [...EXPECTED_PATHS, ...ARCHIVE_PATHS];
function archiveDayHrefRe() {
  return /href="[^"]*(\/(?:pt-br\/(?:grid|conexoes|adivinhe|caca-palavras|linha-do-tempo|codigo|cruzadinha|palavras-conectadas)\/arquivo|en\/(?:grid|connections|guess|word-search|timeline|code|crossword|strands)\/archive)\/(\d{4}-\d{2}-\d{2})\/)"/g;
}

const GROUP_PAGE_PATHS = EXPECTED_PATHS.filter((path) => path.endsWith("/stray-kids/"));

const GAME_ABOUT_PATHS = EXPECTED_PATHS.filter(
  (path) => path !== "/pt-br/" && path !== "/en/" && !GROUP_PAGE_PATHS.includes(path),
);
const GAME_ABOUT_H2 = {
  "pt-br": [/^Como jogar /, /^De onde vêm os dados /, /^Perguntas sobre /],
  en: [/^How to play /, /^Where the .+ data comes from$/, / FAQ$/],
};
const GAME_ABOUT_MIN_WORDS = 300;

function decodeEntities(text) {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

function textOf(html) {
  return decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function countWords(text) {
  return text.split(" ").filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

function gameAboutHtml(html) {
  const start = html.search(/<div[^>]*class="game-about"/);
  if (start < 0) return null;
  const tags = /<\/?div\b[^>]*>/g;
  tags.lastIndex = start;
  let depth = 0;
  for (let match = tags.exec(html); match; match = tags.exec(html)) {
    depth += match[0].startsWith("</") ? -1 : 1;
    if (depth === 0) return html.slice(start, tags.lastIndex);
  }
  return null;
}

function parseArgs(argv) {
  const args = { dir: "dist", env: "prod" };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--dir") args.dir = argv[++i];
    else if (argv[i] === "--env") args.env = argv[++i];
  }
  return args;
}

const failures = [];
function check(condition, message) {
  if (!condition) failures.push(message);
  return condition;
}

function routeHtmlPaths(dist) {
  return EXPECTED_PATHS.map((routePath) =>
    join(dist, ...routePath.split("/").filter(Boolean), "index.html"),
  );
}

function metaContent(html, attr, name) {
  const tag = html.match(new RegExp(`<meta[^>]*${attr}="${name}"[^>]*>`));
  return tag?.[0].match(/content="([^"]*)"/)?.[1];
}

function pngSize(path) {
  const bytes = readFileSync(path);
  if (bytes.subarray(1, 4).toString("latin1") !== "PNG") return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function checkOgImage(dist, html, label) {
  const image = metaContent(html, "property", "og:image");
  if (!check(image?.startsWith(`${PROD_ORIGIN}/og/`), `${label} og:image must be an absolute ${PROD_ORIGIN}/og/ URL, got ${image}`)) {
    return;
  }
  check(metaContent(html, "name", "twitter:card") === "summary_large_image", `${label} twitter:card must be summary_large_image`);
  check(metaContent(html, "name", "twitter:image") === image, `${label} twitter:image must match og:image`);
  check(metaContent(html, "property", "og:image:width") === String(OG_WIDTH), `${label} og:image:width must be ${OG_WIDTH}`);
  check(metaContent(html, "property", "og:image:height") === String(OG_HEIGHT), `${label} og:image:height must be ${OG_HEIGHT}`);
  check(Boolean(metaContent(html, "property", "og:image:alt")), `${label} missing og:image:alt`);
  const [imagePath, query = ""] = image.slice(PROD_ORIGIN.length).split("?");
  const file = join(dist, ...imagePath.split("/").filter(Boolean));
  if (!check(existsSync(file), `${label} og:image ${image} has no file in the build`)) return;
  const version = createHash("sha256").update(readFileSync(file)).digest("hex").slice(0, 8);
  check(query === `v=${version}`, `${label} og:image ${image} must end in ?v=${version}`);
  const size = pngSize(file);
  check(
    size?.width === OG_WIDTH && size?.height === OG_HEIGHT,
    `${label} og:image ${image} must be a ${OG_WIDTH}x${OG_HEIGHT} PNG, got ${size ? `${size.width}x${size.height}` : "no PNG"}`,
  );
}

const noindexRe = /<meta[^>]*name="robots"[^>]*content="noindex"[^>]*>/;

function checkSitemap(dist) {
  const sitemapCandidates = existsSync(dist)
    ? readdirSync(dist).filter((name) => /^sitemap.*\.xml$/.test(name))
    : [];
  check(
    sitemapCandidates.length === 1,
    `expected exactly one dist/sitemap*.xml, found: ${sitemapCandidates.join(", ") || "(none)"}`,
  );
  if (sitemapCandidates.length === 1) {
    const sitemap = readFileSync(join(dist, sitemapCandidates[0]), "utf-8");
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    check(locs.length === SITEMAP_PATHS.length, `sitemap has ${locs.length} <loc> entries, expected ${SITEMAP_PATHS.length}`);
    for (const expected of SITEMAP_PATHS) {
      check(
        locs.includes(`${PROD_ORIGIN}${expected}`),
        `sitemap missing <loc>${PROD_ORIGIN}${expected}</loc>`,
      );
    }
    check(
      locs.every((loc) => !loc.includes("/data/")),
      "sitemap must not reference /data/*",
    );
    const alternates = [...sitemap.matchAll(/<xhtml:link rel="alternate" hreflang="(pt-BR|en)"/g)];
    check(
      alternates.length === locs.length * 2,
      `sitemap has ${alternates.length} xhtml:link alternates, expected ${locs.length * 2}`,
    );
    const defaults = [...sitemap.matchAll(/<xhtml:link rel="alternate" hreflang="x-default" href="https:\/\/kpopquiz\.online\/en\//g)];
    check(
      defaults.length === locs.length,
      `sitemap has ${defaults.length} x-default alternates, expected ${locs.length}`,
    );
  }
}

function checkRobots(dist, env) {
  const robotsPath = join(dist, "robots.txt");
  check(existsSync(robotsPath), "dist/robots.txt missing");
  if (existsSync(robotsPath)) {
    const robots = readFileSync(robotsPath, "utf-8");
    if (env === "prod") {
      check(robots.includes("Allow: /"), "prod robots.txt must Allow: /");
      const disallows = robots.split("\n").filter((line) => line.startsWith("Disallow:"));
      check(
        JSON.stringify(disallows) === JSON.stringify(["Disallow: /data/next/"]),
        `prod robots.txt must Disallow exactly /data/next/, got ${JSON.stringify(disallows)}`,
      );
      check(
        robots.includes(`Sitemap: ${PROD_ORIGIN}/sitemap.xml`),
        "prod robots.txt must reference the sitemap",
      );
    } else {
      check(robots.includes("Disallow: /"), "staging robots.txt must Disallow: /");
      check(!robots.includes("Sitemap:"), "staging robots.txt must not reference a sitemap");
    }
  }
}

function checkRouteHtml(dist, env) {
  const htmls = routeHtmlPaths(dist);
  for (const htmlPath of htmls) {
    check(existsSync(htmlPath), `${htmlPath} missing`);
  }
  const titles = new Set();
  const descriptions = new Set();
  for (const htmlPath of htmls.filter((path) => existsSync(path))) {
    const html = readFileSync(htmlPath, "utf-8");
    const label = htmlPath.replace(dist, "dist");
    check(html.includes('rel="canonical"'), `${label} missing canonical`);
    check(html.includes('hreflang="pt-BR"'), `${label} missing hreflang pt-BR`);
    check(html.includes('hreflang="en"'), `${label} missing hreflang en`);
    check(html.includes('hreflang="x-default"'), `${label} missing hreflang x-default`);
    const routeIndex = htmls.indexOf(htmlPath);
    const path = EXPECTED_PATHS[routeIndex];
    const enPath = EXPECTED_PATHS[(routeIndex % (EXPECTED_PATHS.length / 2)) + EXPECTED_PATHS.length / 2];
    const title = html.match(/<title>([\s\S]*?)<\/title>/)?.[1];
    const description = metaContent(html, "name", "description");
    check(Boolean(title) && !titles.has(title), `${label} must have a unique, nonempty title`);
    check(Boolean(description) && !descriptions.has(description), `${label} must have a unique, nonempty description`);
    titles.add(title);
    descriptions.add(description);
    check(metaContent(html, "property", "og:site_name") === "K-pop Quiz", `${label} missing the consistent site name`);
    const schemas = [];
    for (const match of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
      try {
        schemas.push(JSON.parse(match[1]));
      } catch {
        check(false, `${label} has invalid JSON-LD`);
      }
    }
    const apps = schemas.filter((schema) => schema["@type"] === "WebApplication");
    check(apps.length === 1, `${label} must identify exactly one game application`);
    const app = apps[0];
    check(app?.url === `${PROD_ORIGIN}${path}`, `${label} game application URL must match the canonical`);
    check(app?.["@id"] === `${PROD_ORIGIN}${path}#game`, `${label} game application must have a route-specific identity`);
    check(app?.inLanguage === (path.startsWith("/pt-br/") ? "pt-BR" : "en"), `${label} game application must use the page language`);
    check(app?.description === decodeEntities(description ?? ""), `${label} game application description must match page metadata`);
    check(
      html.includes(`<link rel="canonical" href="${PROD_ORIGIN}${path}"`),
      `${label} canonical must match its own route`,
    );
    check(
      html.includes(`<link rel="alternate" hreflang="x-default" href="${PROD_ORIGIN}${enPath}"`),
      `${label} x-default must point to the English version of this route`,
    );
    check(html.includes('property="og:title"'), `${label} missing og:title`);
    checkOgImage(dist, html, label);
    check(
      !/<a[^>]*href="[^"]*\/data\//.test(html),
      `${label} links to /data/*`,
    );
    const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/);
    check([...html.matchAll(/<h1\b/g)].length === 1, `${label} must have exactly one main heading`);
    check(h1 !== null && textOf(h1[1]).includes("K-pop"), `${label} h1 must mention K-pop`);
    if (env === "prod") {
      check(!noindexRe.test(html), `${label} must not be noindex in prod`);
    } else {
      check(noindexRe.test(html), `${label} must be noindex in staging`);
    }
  }
}

function checkGroupPages(dist) {
  for (const routePath of GROUP_PAGE_PATHS) {
    const htmlPath = join(dist, ...routePath.split("/").filter(Boolean), "index.html");
    if (!existsSync(htmlPath)) continue;
    const label = htmlPath.replace(dist, "dist");
    const html = readFileSync(htmlPath, "utf-8");
    const body = html.match(/data-testid="group-page-body"[^>]*>([\s\S]*?)<\/article>/)?.[1];
    check(Boolean(body), `${label} missing group page body`);
    if (body) {
      const words = countWords(textOf(body));
      check(words >= GAME_ABOUT_MIN_WORDS, `${label} group body has ${words} words, expected at least ${GAME_ABOUT_MIN_WORDS}`);
    }
    check(html.includes('id="group-quiz"') || html.includes('data-testid="group-quiz'), `${label} missing group quiz landmark`);
    check(!/<a[^>]*href="[^"]*\/data\//.test(html), `${label} links to /data/*`);
  }
}

function checkGameText(dist) {
  for (const routePath of GAME_ABOUT_PATHS) {
    const htmlPath = join(dist, ...routePath.split("/").filter(Boolean), "index.html");
    if (!existsSync(htmlPath)) continue;
    const label = htmlPath.replace(dist, "dist");
    const about = gameAboutHtml(readFileSync(htmlPath, "utf-8"));
    if (!check(about !== null, `${label} missing the static game text (.game-about)`)) continue;
    const h2s = [...about.matchAll(/<h2\b[^>]*>([\s\S]*?)<\/h2>/g)].map((m) => textOf(m[1]));
    const expected = GAME_ABOUT_H2[routePath.split("/")[1]];
    check(
      h2s.length === expected.length && h2s.every((h2, i) => expected[i].test(h2)),
      `${label} game text H2s are ${JSON.stringify(h2s)}, expected one heading matching each of ${JSON.stringify(expected.map((pattern) => String(pattern)))}`,
    );
    const words = countWords(textOf(about));
    check(words >= GAME_ABOUT_MIN_WORDS, `${label} game text has ${words} words, expected at least ${GAME_ABOUT_MIN_WORDS}`);
    const html = readFileSync(htmlPath, "utf-8");
    const related = html.match(/<section[^>]*aria-labelledby="related-games-title"[^>]*>([\s\S]*?)<\/section>/)?.[1];
    check(Boolean(related), `${label} missing related games in the static HTML`);
    const relatedLinks = [...(related ?? "").matchAll(/<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)];
    check(relatedLinks.length === 2, `${label} must link to two related games`);
    for (const link of relatedLinks) {
      const target = EXPECTED_PATHS.find((path) => link[1].endsWith(path));
      check(target && target !== routePath && target.split("/")[1] === routePath.split("/")[1], `${label} related game ${link[1]} must be another canonical game in the same language`);
      check(/K-pop|BLACKPINK/.test(textOf(link[2])), `${label} related game link must name its game or group`);
    }
  }
}

function checkIndexNow(dist) {
  const indexNowKeys = existsSync(dist)
    ? readdirSync(dist).filter((name) => /^[0-9a-f]{32}\.txt$/.test(name))
    : [];
  check(indexNowKeys.length === 1, `expected one IndexNow key file in dist/, found ${indexNowKeys.length}`);
  for (const name of indexNowKeys) {
    const key = readFileSync(join(dist, name), "utf-8").trim();
    check(`${key}.txt` === name, `dist/${name} must contain its own key`);
  }
}

function checkRootRedirect(dist) {
  check(!existsSync(join(dist, "index.html")), "dist/index.html must not exist; / redirects to /pt-br/");
  const redirectsPath = join(dist, "_redirects");
  check(existsSync(redirectsPath), "dist/_redirects missing");
  if (existsSync(redirectsPath)) {
    const lines = readFileSync(redirectsPath, "utf-8")
      .split("\n")
      .map((line) => line.trim().split(/\s+/))
      .filter((parts) => parts.length === 3 && !parts[0].startsWith("#"));
    check(
      lines.some((parts) => parts[0] === "/" && parts[1] === "/pt-br/" && parts[2] === "301"),
      "dist/_redirects must send / to /pt-br/ with 301",
    );
  }
  const ptQuiz = join(dist, "pt-br", "index.html");
  if (existsSync(ptQuiz)) {
    const html = readFileSync(ptQuiz, "utf-8");
    const website = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
      .map((match) => {
        try { return JSON.parse(match[1]); } catch { return null; }
      }).find((schema) => schema?.["@type"] === "WebSite");
    check(
      website?.name === "K-pop Quiz" && website?.url === `${PROD_ORIGIN}/`,
      "Portuguese quiz landing must declare the site name with WebSite structured data",
    );
  }
}

function checkDailyArchives(dist, env) {
  const dayPaths = [];
  for (let index = 0; index < ARCHIVE_PATHS.length; index += 2) {
    const ptPath = ARCHIVE_PATHS[index];
    const enPath = ARCHIVE_PATHS[index + 1];
    for (const [routePath, other] of [
      [ptPath, enPath],
      [enPath, ptPath],
    ]) {
      const htmlPath = join(dist, ...routePath.split("/").filter(Boolean), "index.html");
      if (!check(existsSync(htmlPath), `${htmlPath} missing`)) continue;
      const label = htmlPath.replace(dist, "dist");
      const html = readFileSync(htmlPath, "utf-8");
      check(html.includes(`<link rel="canonical" href="${PROD_ORIGIN}${routePath}"`), `${label} canonical must match its own route`);
      check(html.includes(`href="${PROD_ORIGIN}${other}"`), `${label} must declare its language pair ${other}`);
      check(env !== "prod" || !noindexRe.test(html), `${label} must not be noindex in prod`);
      check([...html.matchAll(/<h1\b/g)].length === 1, `${label} must have exactly one main heading`);
      checkOgImage(dist, html, label);
      const days = [...html.matchAll(archiveDayHrefRe())];
      const dates = days.map((match) => match[2]);
      check(dates.join() === [...dates].toSorted().toReversed().join(), `${label} must list the days newest first`);
      dayPaths.push(...days.map((match) => match[1]));
    }
  }
  for (const routePath of dayPaths) {
    const htmlPath = join(dist, ...routePath.split("/").filter(Boolean), "index.html");
    if (!check(existsSync(htmlPath), `${htmlPath} missing`)) continue;
    const label = htmlPath.replace(dist, "dist");
    const html = readFileSync(htmlPath, "utf-8");
    check(noindexRe.test(html), `${label} must be noindex`);
    check(html.includes(`<link rel="canonical" href="${PROD_ORIGIN}${routePath}"`), `${label} canonical must be its own URL`);
    check(!html.includes("application/ld+json"), `${label} must not declare structured data`);
  }
}

function checkPrivacy(dist) {
  for (const routePath of ["/pt-br/privacidade/", "/en/privacy/"]) {
    const htmlPath = join(dist, ...routePath.split("/").filter(Boolean), "index.html");
    check(existsSync(htmlPath), `${htmlPath} missing`);
    if (!existsSync(htmlPath)) continue;
    const html = readFileSync(htmlPath, "utf-8");
    const label = htmlPath.replace(dist, "dist");
    check(noindexRe.test(html), `${label} must be noindex`);
  }
}

function checkNotFound(dist) {
  const notFound = join(dist, "404.html");
  check(existsSync(notFound), "dist/404.html missing");
  if (existsSync(notFound)) {
    const html = readFileSync(notFound, "utf-8");
    check(noindexRe.test(html), "dist/404.html must be noindex");
    check(!html.includes('rel="canonical"'), "dist/404.html must not declare a canonical URL");
    check(!/<link[^>]*hreflang=/.test(html), "dist/404.html must not declare hreflang alternates");
    check(!html.includes("application/ld+json"), "dist/404.html must not contain application/ld+json");
    check(!html.includes('property="og:url"'), "dist/404.html must not declare og:url");
    check(html.includes('data-testid="not-found"'), "dist/404.html must render the not-found content");
    checkOgImage(dist, html, "dist/404.html");
  }
}

function checkHeaders(dist) {
  const headersPath = join(dist, "_headers");
  check(existsSync(headersPath), "dist/_headers missing");
  if (existsSync(headersPath)) {
    const headers = readFileSync(headersPath, "utf-8");
    check(headers.includes("/data/*"), "dist/_headers must cover /data/*");
    check(headers.includes("X-Robots-Tag"), "dist/_headers must set X-Robots-Tag");
    check(headers.includes("noindex"), "dist/_headers must set noindex for /data/*");
    check(headers.includes("Strict-Transport-Security"), "dist/_headers must set Strict-Transport-Security");
    check(headers.includes("X-Frame-Options"), "dist/_headers must set X-Frame-Options");
  }
}

function squash(text) {
  return text.replaceAll("\u2011", "-").replace(/\s+/g, "");
}

function markdownSquash(markdown) {
  return squash(markdown.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replaceAll("**", ""));
}

function staticRegion(routePath, html) {
  if (GROUP_PAGE_PATHS.includes(routePath)) {
    return html.match(/data-testid="group-page-body"[^>]*>([\s\S]*?)<\/article>/)?.[1] ?? null;
  }
  if (GAME_ABOUT_PATHS.includes(routePath)) return gameAboutHtml(html);
  return html.match(/<section[^>]*class="platform-overview"[\s\S]*?<\/section>/)?.[0] ?? null;
}

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? htmlFiles(join(dir, entry.name))
      : entry.name.endsWith(".html")
        ? [join(dir, entry.name)]
        : [],
  );
}

const markdownLinkRe = /<link\b[^>]*type="text\/markdown"[^>]*>/g;

function checkMarkdownTwins(dist) {
  const withLink = new Set();
  for (const routePath of EXPECTED_PATHS) {
    const htmlPath = join(dist, ...routePath.split("/").filter(Boolean), "index.html");
    const segments = routePath.split("/").filter(Boolean);
    const slug = segments.length > 1 ? segments.join("-") : `${segments[0]}-quiz`;
    const label = `dist${routePath}`;
    if (!existsSync(htmlPath)) continue;
    withLink.add(htmlPath);
    const html = readFileSync(htmlPath, "utf-8");
    const links = html.match(markdownLinkRe) ?? [];
    check(links.length === 1, `${label} must have exactly one text/markdown link, found ${links.length}`);
    const href = links[0]?.match(/href="([^"]*)"/)?.[1];
    check(href === `${PROD_ORIGIN}/llms/${slug}.md`, `${label} text/markdown link must point to /llms/${slug}.md, got ${href}`);
    const mdPath = join(dist, "llms", `${slug}.md`);
    if (!check(existsSync(mdPath), `${label} text/markdown link points to a file missing from the build: llms/${slug}.md`)) continue;
    const markdown = markdownSquash(readFileSync(mdPath, "utf-8"));
    const region = staticRegion(routePath, html);
    if (!check(region !== null, `${label} has no static content region to compare with its Markdown`)) continue;
    const staticHtml = region.replace(/<astro-island\b[\s\S]*?<\/astro-island>/g, " ");
    const texts = [...staticHtml.matchAll(/<(h1|h2|h3|p|li|summary)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((match) => textOf(match[2]));
    const h1 = html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/);
    if (h1 && !html.includes("data-testid=\"home-hub\"")) texts.push(textOf(h1[1]));
    check(texts.length > 0, `${label} static content has no text to compare`);
    for (const text of texts) {
      const needle = squash(text);
      check(needle === "" || markdown.includes(needle), `llms/${slug}.md lost text from ${label}: "${text.slice(0, 80)}"`);
    }
  }
  for (const htmlPath of htmlFiles(dist)) {
    if (withLink.has(htmlPath)) continue;
    check(!markdownLinkRe.test(readFileSync(htmlPath, "utf-8")), `${htmlPath.replace(dist, "dist")} must not link a text/markdown alternate`);
    markdownLinkRe.lastIndex = 0;
  }
}

function checkLlms(dist) {
  check(existsSync(join(dist, "llms.txt")), "dist/llms.txt missing");
  for (const name of EXPECTED_LLMS) {
    check(existsSync(join(dist, "llms", name)), `dist/llms/${name} missing`);
  }
  check(
    !existsSync(join(dist, "llms")) ||
      readdirSync(join(dist, "llms")).every((name) => statSync(join(dist, "llms", name)).isFile()),
    "unexpected entries under dist/llms",
  );
  check(
    !existsSync(join(dist, "llms")) || readdirSync(join(dist, "llms")).length === EXPECTED_LLMS.length,
    "dist/llms must hold exactly the generated Markdown files",
  );
  checkMarkdownTwins(dist);
}

function main() {
  const { dir, env } = parseArgs(process.argv.slice(2));
  const dist = dir;
  check(["prod", "staging"].includes(env), `unknown --env "${env}"`);

  checkSitemap(dist);
  checkRobots(dist, env);
  checkRouteHtml(dist, env);
  checkGameText(dist);
  checkGroupPages(dist);
  checkIndexNow(dist);
  checkRootRedirect(dist);
  checkDailyArchives(dist, env);
  checkPrivacy(dist);
  checkNotFound(dist);
  checkHeaders(dist);
  checkLlms(dist);
  for (const issue of findLocaleIsolationFailures(dist)) check(false, issue);

  if (failures.length > 0) {
    for (const failure of failures) console.error(`seo:verify FAIL: ${failure}`);
    process.exit(1);
  }
  console.log(`seo:verify OK (${env}): root 301 to /pt-br/, 404 page, sitemap ${SITEMAP_PATHS.length} URLs, robots, head tags, OG cards, h1, game text, IndexNow key, _headers, llms.txt, Markdown twins, privacy noindex`);
}

main();
