import { getMessages } from "../i18n/catalog";
import type { Messages, SeoRouteKey } from "../i18n/catalog-types";
import type { GameAboutKey } from "../i18n/game-about";
import { getGroupPageCopy, groupFactRevisionLabel } from "../i18n/group-pages";
import { isGroupPageKey } from "./group-pages";
import type { Locale } from "./quiz-types";
import { ARCHIVE_GAMES, ARCHIVE_PATHS } from "./daily-archive";
import { RELATED_GAMES, RELATED_GAMES_HEADING } from "./related-games";
import { SEO_ROUTES, seoAbsoluteUrl, seoGameName, seoRoute, seoRouteSlug, type SeoRoute } from "./seo-routes";
import { MAP_SOURCES_NOTE, WIKIDATA_SOURCE, WIKIPEDIA_SOURCE } from "./site-sources";

const GAME_FIELD_PREFIX = {
  grid: "grid",
  connections: "connections",
  nameGuess: "nameGuess",
  wordSearch: "wordSearch",
  mapPilot: "map",
  timeline: "timeline",
  code: "code",
  crossword: "crossword",
  strands: "strands",
} as const satisfies Record<GameAboutKey, string>;

const ALSO_IN: Record<Locale, string> = {
  "pt-BR": "Também em inglês:",
  en: "Also in Portuguese:",
};

export function seoMarkdownPath(route: SeoRoute): string {
  return `/llms/${seoRouteSlug(route)}.md`;
}

function link(label: string, url: string): string {
  return `[${label}](${url})`;
}

function numbered(items: readonly string[]): string[] {
  return items.map((item, index) => `${index + 1}. ${item}`);
}

function bulleted(items: readonly string[]): string[] {
  return items.map((item) => `- ${item}`);
}

function header(route: SeoRoute, title: string): string[] {
  return [
    `# ${title}`,
    "",
    `Canonical: ${seoAbsoluteUrl(route.path)}`,
    `${ALSO_IN[route.locale]} ${seoAbsoluteUrl(route.alternatePath)}`,
    "",
  ];
}

function gameCards(route: SeoRoute, messages: Messages, keys: readonly SeoRouteKey[]): string[] {
  return keys.flatMap((key) => [
    `### ${link(messages.overview.games[key].title, seoAbsoluteUrl(seoRoute(key, route.locale).path))}`,
    "",
    messages.overview.games[key].description,
    "",
  ]);
}

function homeBody(route: SeoRoute, messages: Messages): string[] {
  const { overview } = messages;
  const gameKeys = SEO_ROUTES.filter((r) => r.locale === route.locale).map((r) => r.key);
  const archiveLinks = ARCHIVE_GAMES.map((game) =>
    `- ${link(seoGameName(game, messages), seoAbsoluteUrl(ARCHIVE_PATHS[game][route.locale]))}`,
  );
  return [
    ...header(route, messages.hubTitle),
    `## ${overview.title}`,
    "",
    overview.intro,
    "",
    `## ${overview.modesTitle}`,
    "",
    overview.modesBody,
    "",
    ...gameCards(route, messages, gameKeys),
    `### ${overview.quizTitle}`,
    "",
    messages.intro,
    "",
    ...numbered(messages.quizHowToPlay),
    "",
    `### ${overview.recordsTitle}`,
    "",
    overview.recordsBody,
    "",
    `## ${messages.gameArchive.homeTitle}`,
    "",
    ...archiveLinks,
    "",
  ];
}

function gameBody(route: SeoRoute, key: GameAboutKey, messages: Messages): string[] {
  const prefix = GAME_FIELD_PREFIX[key];
  const copy = messages.about.games[key];
  return [
    ...header(route, messages[`${prefix}Title`]),
    messages[`${prefix}Eyebrow`],
    "",
    messages[`${prefix}Intro`],
    "",
    `## ${messages.howToPlayTitle}`,
    "",
    ...numbered(messages[`${prefix}HowToPlay`]),
    "",
    `## ${copy.howToPlayHeading}`,
    "",
    ...copy.howToPlay.flatMap((paragraph) => [paragraph, ""]),
    `## ${copy.dataSourcesHeading}`,
    "",
    copy.dataSourcesSummary,
    "",
    messages.about.dataSourcesDetailsLabel,
    "",
    ...copy.dataSources.flatMap((paragraph) => [paragraph, ""]),
    `## ${copy.faqHeading}`,
    "",
    ...copy.faq.flatMap((item) => [`### ${item.question}`, "", item.answer, ""]),
    `## ${RELATED_GAMES_HEADING[route.locale]}`,
    "",
    ...gameCards(route, messages, RELATED_GAMES[key]),
  ];
}

function groupBody(route: SeoRoute, messages: Messages): string[] {
  const slug = route.key.slice("group:".length);
  const copy = getGroupPageCopy(slug, route.locale);
  const dailyGames = SEO_ROUTES.filter((r) => r.locale === route.locale);
  return [
    ...header(route, copy.title),
    copy.kicker,
    "",
    copy.intro,
    "",
    `## ${copy.onThisPage}`,
    "",
    ...numbered(copy.onThisPageSteps),
    "",
    `## ${copy.quizHeading}`,
    "",
    copy.quizIntro,
    "",
    `## ${copy.wordSearchHeading}`,
    "",
    copy.wordSearchIntro,
    "",
    `## ${copy.aboutHeading}`,
    "",
    ...copy.about.flatMap((paragraph) => [paragraph, ""]),
    `## ${copy.factsHeading}`,
    "",
    ...bulleted(
      copy.facts.map(
        (fact) => `${fact.label} ${link(groupFactRevisionLabel(route.locale, fact.revisionId), fact.sourceUrl)}`,
      ),
    ),
    "",
    `## ${copy.rosterHeading}`,
    "",
    `### ${copy.currentMembersHeading}`,
    "",
    ...bulleted(copy.currentMembers),
    "",
    `### ${copy.formerMembersHeading}`,
    "",
    ...bulleted(copy.formerMembers.map((member) => `**${member.name}**. ${member.note}`)),
    "",
    `## ${copy.dailyGamesHeading}`,
    "",
    copy.dailyGamesIntro,
    "",
    ...bulleted(
      dailyGames.map((game) => link(messages.overview.games[game.key].title, seoAbsoluteUrl(game.path))),
    ),
    "",
    `## ${copy.sourcesHeading}`,
    "",
    copy.sourcesNote,
    "",
  ];
}

function sourcesFooter(route: SeoRoute, messages: Messages): string[] {
  const line =
    route.key === "mapPilot"
      ? MAP_SOURCES_NOTE[route.locale]
      : `${messages.attribution}: ${link(WIKIDATA_SOURCE.label, WIKIDATA_SOURCE.url)} ${messages.and} ${link(WIKIPEDIA_SOURCE.label, WIKIPEDIA_SOURCE.url)}`;
  return ["---", "", line, ""];
}

export function routeMarkdown(route: SeoRoute): string {
  const messages = getMessages(route.locale);
  let body: string[];
  if (isGroupPageKey(route.key)) body = groupBody(route, messages);
  else if (route.key === "quiz") body = homeBody(route, messages);
  else body = gameBody(route, route.key, messages);
  return [...body, ...sourcesFooter(route, messages)].join("\n").replaceAll("\u2011", "-");
}
