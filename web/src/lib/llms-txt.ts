import { getMessages } from "../i18n/catalog";
import { getGroupPageCopy } from "../i18n/group-pages";
import { isGroupPageKey } from "./group-pages";
import type { Locale } from "./quiz-types";
import { seoMarkdownPath } from "./route-markdown";
import { GROUP_SEO_ROUTES, SEO_PROD_ORIGIN, SEO_ROUTES, seoAbsoluteUrl, type SeoRoute } from "./seo-routes";

function item(route: SeoRoute): string {
  const meta = isGroupPageKey(route.key)
    ? getGroupPageCopy(route.key.slice("group:".length), route.locale).meta
    : getMessages(route.locale).meta[route.key];
  return `- [${meta.title}](${seoAbsoluteUrl(route.path)}): ${meta.description} ([Markdown](${seoAbsoluteUrl(seoMarkdownPath(route))}))`;
}

function gamesIn(locale: Locale): string[] {
  return SEO_ROUTES.filter((route) => route.locale === locale).map(item);
}

export function buildLlmsTxt(): string {
  return [
    "# K-pop Quiz",
    "",
    `> K-pop Quiz em ${SEO_PROD_ORIGIN}: jogos diários de K-pop em português (pt-BR) e inglês (en), com fontes verificáveis a cada resposta.`,
    `> K-pop Quiz at ${SEO_PROD_ORIGIN}: daily K-pop games in Portuguese (pt-BR) and English (en), with verifiable sources for every answer.`,
    "",
    "## Jogos em português",
    "",
    ...gamesIn("pt-BR"),
    "",
    "## Games in English",
    "",
    ...gamesIn("en"),
    "",
    "## Páginas de grupo / Group pages",
    "",
    ...GROUP_SEO_ROUTES.map(item),
    "",
    "## Proveniência e licença",
    "",
    "Cada resposta cita a fonte: Wikidata (CC0,",
    "https://www.wikidata.org/wiki/Wikidata:Copyright) e Wikipedia",
    "(CC BY-SA 4.0, https://creativecommons.org/licenses/by-sa/4.0/).",
    "O quiz de mapa cita a agenda oficial da YG e o MusicBrainz (CC0).",
    "Os arquivos em `/data/` são dados brutos para o app e não são indexados.",
    "",
  ].join("\n").replaceAll("\u2011", "-");
}
