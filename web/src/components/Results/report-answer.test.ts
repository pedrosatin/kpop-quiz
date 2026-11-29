import { describe, expect, it } from "vitest";
import { getMessages } from "../../i18n/catalog";
import {
  REPORT_ISSUE_URL,
  REPORT_LABEL,
  REPORT_MAX_SOURCES,
  REPORT_TEMPLATE,
  REPORT_URL_LIMIT,
  reportIssueUrl,
  reportSources,
  type AnswerReport,
} from "./report-answer";

const PUZZLE_ID = "a".repeat(64);
const WIKIPEDIA = "https://en.wikipedia.org/w/index.php?curid=4248909&oldid=1377238242";
const WIKIDATA = "https://www.wikidata.org/w/index.php?title=Q483172&oldid=2563926868";

function revision(n: number): string {
  return `https://pt.wikipedia.org/w/index.php?curid=${90000000 + n}&oldid=${1300000000 + n}`;
}

function parse(href: string) {
  const url = new URL(href);
  return {
    base: `${url.origin}${url.pathname}`,
    template: url.searchParams.get("template"),
    labels: url.searchParams.get("labels"),
    title: url.searchParams.get("title") ?? "",
    body: url.searchParams.get("body") ?? "",
  };
}

describe("reportIssueUrl", () => {
  it.each(["pt-BR", "en"] as const)("fills game, date, puzzle_id, language and revisions, encoded, in %s", (locale) => {
    const messages = getMessages(locale);
    const href = reportIssueUrl(
      { game: "wordSearch", referenceDate: "2026-11-29", puzzleId: PUZZLE_ID, sources: [WIKIPEDIA, WIKIDATA] },
      locale,
      messages,
    );
    expect(href.startsWith(`${REPORT_ISSUE_URL}?`)).toBe(true);
    expect(href).not.toMatch(/[\s"<>]/);
    expect(href).toContain(encodeURIComponent(WIKIPEDIA));

    const { base, template, labels, title, body } = parse(href);
    expect(base).toBe(REPORT_ISSUE_URL);
    expect(template).toBe(REPORT_TEMPLATE);
    expect(labels).toBe(REPORT_LABEL);
    expect(title).toBe(messages.reportAnswer.title("wordSearch", "2026-11-29"));
    expect(body).toContain(`${messages.reportAnswer.game}: ${messages.reportAnswer.gameName("wordSearch")} (\`wordSearch\`)`);
    expect(body).toContain(`${messages.reportAnswer.date}: 2026-11-29`);
    expect(body).toContain(`puzzle_id: \`${PUZZLE_ID}\``);
    expect(body).toContain(`${messages.reportAnswer.locale}: ${locale}`);
    expect(body).toContain(`  - ${WIKIPEDIA}`);
    expect(body).toContain(`  - ${WIKIDATA}`);
  });

  it("writes the title and body in each language", () => {
    const report: AnswerReport = { game: "nameGuess", referenceDate: "2026-11-29", puzzleId: PUZZLE_ID };
    const pt = parse(reportIssueUrl(report, "pt-BR", getMessages("pt-BR")));
    const en = parse(reportIssueUrl(report, "en", getMessages("en")));
    expect(pt.title).toBe("Resposta errada: Adivinhe o nome · 2026-11-29");
    expect(en.title).toBe("Wrong answer: Name Guess · 2026-11-29");
    expect(pt.body).toContain("Data de referência: 2026-11-29");
    expect(pt.body).toContain("### O que está errado?");
    expect(en.body).toContain("Reference date: 2026-11-29");
    expect(en.body).toContain("### What is wrong?");
  });

  it("says when the board has no revision, date or id", () => {
    const { title, body } = parse(reportIssueUrl({ game: "quiz" }, "pt-BR", getMessages("pt-BR")));
    expect(title).toBe("Resposta errada: Quiz · —");
    expect(body).toContain("puzzle_id: `—`");
    expect(body).toContain("Revisões da fonte: nenhuma no resultado");
  });

  it("carries only what the report names, nothing about the player", () => {
    const report = {
      game: "grid",
      referenceDate: "2026-11-29",
      puzzleId: PUZZLE_ID,
      sources: [WIKIPEDIA],
      guesses: ["BTS", "TWICE"],
      score: 7,
      shareText: "K-pop Quiz #42 · 7/9",
    } as AnswerReport;
    const href = reportIssueUrl(report, "en", getMessages("en"));
    for (const leak of ["BTS", "TWICE", "7%2F9", "%2342", "guesses", "score", "shareText"]) {
      expect(href).not.toContain(leak);
    }
  });

  it("drops repeats and anything that is not an https URL", () => {
    expect(reportSources([WIKIPEDIA, WIKIPEDIA, "javascript:alert(1)", "http://example.com/x", "", null, undefined, WIKIDATA]))
      .toEqual([WIKIPEDIA, WIKIDATA]);
  });

  it("stays under the limit with hundreds of revisions and counts the ones left out", () => {
    const sources = Array.from({ length: 600 }, (_, n) => revision(n));
    const href = reportIssueUrl({ game: "quiz", referenceDate: "2026-11-29", puzzleId: PUZZLE_ID, sources }, "pt-BR", getMessages("pt-BR"));
    expect(href.length).toBeLessThan(REPORT_URL_LIMIT);
    const { body } = parse(href);
    expect(body).toContain(revision(0));
    expect(body).toContain(revision(REPORT_MAX_SOURCES - 1));
    expect(body).not.toContain(revision(REPORT_MAX_SOURCES));
    expect(body).toContain(`e mais ${600 - REPORT_MAX_SOURCES}`);
  });

  it("stays under the limit when the revision URLs themselves are huge", () => {
    const sources = Array.from({ length: 40 }, (_, n) => `${revision(n)}&pad=${"é".repeat(600)}`);
    const href = reportIssueUrl(
      { game: "connections", referenceDate: "2026-11-29", puzzleId: "x".repeat(5000), sources },
      "en",
      getMessages("en"),
    );
    expect(href.length).toBeLessThan(REPORT_URL_LIMIT);
    expect(parse(href).body).toMatch(/and \d+ more/);
  });

  it("preserves surrogate pairs when truncating long fields", () => {
    const href = reportIssueUrl(
      { game: "connections", referenceDate: "2026-11-29", puzzleId: `${"x".repeat(127)}😀extra`, sources: [] },
      "en",
      getMessages("en"),
    );
    const { body } = parse(href);
    expect(body).toContain(`puzzle_id: \`${"x".repeat(127)}😀\``);
    expect(body).not.toContain("\uFFFD");
    expect(href).not.toContain("%EF%BF%BD");
  });
});
