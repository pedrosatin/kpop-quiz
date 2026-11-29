import type {  Messages, SeoRouteKey  } from "../../i18n/catalog-types";
import type { Locale } from "../../lib/quiz-types";
import { sourceTarget } from "../../lib/source-label";

export const REPORT_ISSUE_URL = "https://github.com/pedrosatin/kpop-quiz/issues/new";
/** File name under `.github/ISSUE_TEMPLATE/`; the template adds the label. */
export const REPORT_TEMPLATE = "resposta-incorreta.md";
export const REPORT_LABEL = "resposta-incorreta";
/** Longest report URL; browsers and GitHub take longer ones, some proxies do not. */
export const REPORT_URL_LIMIT = 8000;
/** Most source revisions listed before the rest become "and N more". */
export const REPORT_MAX_SOURCES = 30;

const ID_MAX = 128;

/**
 * What a report says about the board: the game, its day, its id and the
 * revisions behind its answers. It has no field for guesses, scores or
 * anything else about the player, so none can reach the issue.
 */
export interface AnswerReport {
  game: SeoRouteKey;
  referenceDate?: string | null | undefined;
  puzzleId?: string | null | undefined;
  /** Revision URLs of the board's sources, in any order and with repeats. */
  sources?: readonly string[] | undefined;
}

/** Https revision URLs, without repeats, in first-seen order. */
export function reportSources(urls: readonly (string | null | undefined)[]): string[] {
  const seen = new Set<string>();
  for (const raw of urls) {
    const href = raw ? sourceTarget(raw)?.href : undefined;
    if (href) seen.add(href);
  }
  return [...seen];
}

function shortField(value: string | null | undefined): string {
  const text = value?.trim();
  return text ? Array.from(text).slice(0, ID_MAX).join("") : "—";
}

function reportBody(report: AnswerReport, locale: Locale, t: Messages["reportAnswer"], sources: string[], hidden: number): string {
  const lines = [
    t.intro,
    "",
    `- ${t.game}: ${t.gameName(report.game)} (\`${report.game}\`)`,
    `- ${t.date}: ${shortField(report.referenceDate)}`,
    `- puzzle_id: \`${shortField(report.puzzleId)}\``,
    `- ${t.locale}: ${locale}`,
    `- ${t.sources}:${sources.length || hidden ? "" : ` ${t.noSources}`}`,
    ...sources.map((url) => `  - ${url}`),
    ...(hidden > 0 ? [`  - ${t.moreSources(hidden)}`] : []),
    "",
    t.prompt,
  ];
  return lines.join("\n");
}

function issueUrl(title: string, body: string): string {
  const params = new URLSearchParams({ template: REPORT_TEMPLATE, labels: REPORT_LABEL, title, body });
  return `${REPORT_ISSUE_URL}?${params.toString()}`;
}

/**
 * The `issues/new` URL of a report, title and body filled in the player's
 * language. When the sources do not fit under `REPORT_URL_LIMIT`, the list
 * keeps as many as fit and counts the rest.
 */
export function reportIssueUrl(report: AnswerReport, locale: Locale, messages: Messages): string {
  const t = messages.reportAnswer;
  const title = t.title(report.game, shortField(report.referenceDate));
  const all = reportSources(report.sources ?? []);
  const build = (count: number) => issueUrl(title, reportBody(report, locale, t, all.slice(0, count), all.length - count));
  let low = 0;
  let high = Math.min(all.length, REPORT_MAX_SOURCES);
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    if (build(mid).length < REPORT_URL_LIMIT) low = mid;
    else high = mid - 1;
  }
  return build(low);
}
