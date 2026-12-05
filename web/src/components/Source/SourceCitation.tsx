import type { ComponentChildren } from "preact";
import type {  Messages  } from "../../i18n/catalog-types";
import { formatRevisionTimestamp } from "../../lib/format-date";
import type { Locale } from "../../lib/quiz-types";
import { sourcePlace, sourceProject, sourceTarget } from "../../lib/source-label";

export interface SourceCitationProps {
  url: string;
  revision: number | string | null;
  /** ISO-8601 UTC instant of the cited revision, when the artifact has it. */
  revisionTimestamp?: string | null | undefined;
  /** The published locator: read as a place, kept whole in `data-locator`. */
  locator?: string | undefined;
  /** Shown as the site when the URL cannot be linked. */
  fallbackSite?: string | undefined;
  messages: Messages;
  entity?: string | undefined;
  locale?: Locale;
  /** Extra text between the citation and the link, such as a cited reference. */
  children?: ComponentChildren;
}

/**
 * The site a citation names: the site and language of a linked URL
 * ("Wikipédia em inglês"), otherwise the caller's fallback.
 */
export function citedSite<F extends string | undefined>(url: string, fallbackSite: F, messages: Messages): string | F {
  const target = sourceTarget(url);
  return target ? messages.source.site(target.site) : fallbackSite;
}

/**
 * The project of a URL in words ("Wikipédia"), the fallback site for a
 * caller whose source carries no project of its own.
 */
export function projectSite(url: string, messages: Messages): string | undefined {
  const project = sourceProject(url);
  return project ? messages.source.project(project) : undefined;
}

/** Visible site clause with an optional revision date, never the raw revision id. */
export function citedRevisionLabel(
  site: string,
  revisionTimestamp: string | null | undefined,
  messages: Messages,
  locale: Locale,
): string {
  return messages.source.citedWithVersion(
    site,
    formatRevisionTimestamp(revisionTimestamp, locale),
  );
}

function citationText(
  { url, revisionTimestamp, locator, fallbackSite, messages, locale = "pt-BR" }: SourceCitationProps,
): string {
  const site = citedSite(url, fallbackSite, messages);
  const parts = [
    site ? citedRevisionLabel(site, revisionTimestamp, messages, locale) : undefined,
    locator ? messages.source.place(sourcePlace(locator)) : undefined,
  ];
  return `${parts.filter(Boolean).join(", ")}.`;
}

/**
 * The link to a cited revision, named after its destination ("Abrir esta
 * revisão na Wikipédia em inglês"). An unsafe or malformed URL renders
 * nothing. The revision id goes to the title when present; otherwise the
 * locator does.
 */
export function SourceLink({
  url,
  locator,
  revision,
  messages,
  entity,
}: {
  url: string;
  locator?: string | undefined;
  revision?: number | string | null | undefined;
  entity?: string | undefined;
  messages: Messages;
}) {
  const target = sourceTarget(url);
  if (!target) return null;
  const title = revision !== null && revision !== undefined && revision !== ""
    ? String(revision)
    : locator;
  const license = target.site.kind === "wikipedia" ? "CC BY-SA 4.0" : target.site.kind === "wikidata" ? "CC0" : null;
  const revisionLabel = typeof revision === "number" ? messages.source.revision(revision) : revision;
  const metadata = [revisionLabel, license].filter(Boolean).join(" · ");
  return (
    <>
      {entity && metadata && <span class="source-citation-text source-link-metadata">{metadata} </span>}
      <a
        class="source-citation-link"
        href={target.href}
        target="_blank"
        rel="noopener noreferrer"
        title={title}
        aria-label={entity ? messages.openSourceNamed(messages.source.site(target.site), entity) : undefined}
      >
        {entity ? messages.openSource : messages.source.open(target.site)}
      </a>
    </>
  );
}

/**
 * One cited revision as a player reads it: "Wikipédia em inglês (versão de
 * 15 de nov. de 2025), no resumo do artigo." then a link that says where it
 * leads. The revision id stays in the link href and title; the raw locator
 * stays in `data-locator`. An unsafe URL is not linked.
 */
export function SourceCitation(props: SourceCitationProps) {
  const { url, locator, revision, messages, entity, children } = props;
  const linked = sourceTarget(url) !== null;
  return (
    <span class="source-citation" data-locator={locator}>
      <span class="source-citation-text" title={linked ? undefined : locator}>{citationText(props)}</span>
      {children}
      {linked && " "}
      <SourceLink url={url} locator={locator} revision={revision} messages={messages} entity={entity} />
    </span>
  );
}
