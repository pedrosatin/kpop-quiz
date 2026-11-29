import type { SourcePlace, SourceProject, SourceSite } from "../lib/source-label";

export interface SourceMessages {
  /** The site and its language: "Wikipédia em inglês", "Wikidata". */
  site: (site: SourceSite) => string;
  /** A project without its language, for a URL that is not linked. */
  project: (project: SourceProject) => string;
  revision: (id: number) => string;
  /** Visible version clause: "versão de 15 de nov. de 2025". */
  versionFrom: (date: string) => string;
  /**
   * Site label with an optional revision date in place of the raw revision
   * id: "Wikipédia em inglês (versão de …)" or just the site when legacy.
   */
  citedWithVersion: (site: string, versionDate: string | null | undefined) => string;
  place: (place: SourcePlace) => string;
  /** Text of the link to the cited revision, naming its destination. */
  open: (site: SourceSite) => string;
}

export interface SourceCopy {
  languages: Record<string, string>;
  wikipedia: (language: string) => string;
  wikipediaCode: (code: string) => string;
  projects: Record<SourceProject, string>;
  revision: (id: number) => string;
  versionFrom: (date: string) => string;
  places: Record<Exclude<SourcePlace["kind"], "statement">, string>;
  properties: Record<string, string>;
  statement: (property: string) => string;
  statementCode: (id: string) => string;
  openWikipedia: (site: string) => string;
  openWikidata: string;
  openOther: (host: string) => string;
}

function siteLabel(copy: SourceCopy, site: SourceSite): string {
  if (site.kind === "wikidata") return "Wikidata";
  if (site.kind === "other") return site.host;
  const language = copy.languages[site.language];
  return language ? copy.wikipedia(language) : copy.wikipediaCode(site.language);
}

function placeLabel(copy: SourceCopy, place: SourcePlace): string {
  if (place.kind !== "statement") return copy.places[place.kind];
  const name = copy.properties[place.property];
  return name ? copy.statement(name) : copy.statementCode(place.property);
}

function openLabel(copy: SourceCopy, site: SourceSite): string {
  if (site.kind === "wikidata") return copy.openWikidata;
  if (site.kind === "other") return copy.openOther(site.host);
  return copy.openWikipedia(siteLabel(copy, site));
}

export function sourceMessagesFromCopy(copy: SourceCopy): SourceMessages {
  return {
    site: (site) => siteLabel(copy, site),
    project: (project) => copy.projects[project],
    revision: copy.revision,
    versionFrom: copy.versionFrom,
    citedWithVersion: (site, versionDate) => (
      versionDate ? `${site} (${copy.versionFrom(versionDate)})` : site
    ),
    place: (place) => placeLabel(copy, place),
    open: (site) => openLabel(copy, site),
  };
}
