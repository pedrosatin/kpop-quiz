import { cleanup, render, screen } from "@testing-library/preact";
import { afterEach, describe, expect, it } from "vitest";
import { getMessages } from "../../i18n/catalog";
import { formatCalendarDate } from "../../lib/format-date";
import { citedSite, projectSite, SourceCitation } from "./SourceCitation";

afterEach(cleanup);

const url = "https://en.wikipedia.org/w/index.php?curid=69853256&oldid=1304966710";
const locator = "wikipedia:en:pageid=69853256:revid=1304966710#extract[94:98]";
const timestamp = "2025-11-15T12:34:56Z";

describe("SourceCitation", () => {
  it("shows the revision date in Portuguese with the id in the link href and title", () => {
    const date = formatCalendarDate("2025-11-15", "pt-BR");
    render(
      <SourceCitation
        url={url}
        revision={1304966710}
        revisionTimestamp={timestamp}
        locator={locator}
        locale="pt-BR"
        messages={getMessages("pt-BR")}
      />,
    );
    expect(screen.getByText(`Wikipédia em inglês (versão de ${date}), no resumo do artigo.`)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("1304966710");
    const link = screen.getByRole("link", { name: "Abrir esta revisão na Wikipédia em inglês" });
    expect(link).toHaveAttribute("href", url);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("title", "1304966710");
    expect(link.closest(".source-citation")).toHaveAttribute("data-locator", locator);
    expect(document.body.textContent).not.toContain("pageid=");
  });

  it("shows the revision date in English for Wikidata with the id in the title", () => {
    const claim = "claims/P569/Q85884933$FA/references/abc";
    const date = formatCalendarDate("2025-11-15", "en");
    render(
      <SourceCitation
        url="https://www.wikidata.org/w/index.php?title=Q85884933&oldid=25"
        revision={25}
        revisionTimestamp={timestamp}
        locator={claim}
        locale="en"
        messages={getMessages("en")}
      />,
    );
    expect(screen.getByText(`Wikidata (version from ${date}), in the "date of birth" statement.`)).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/revision\s+25/);
    expect(screen.getByRole("link", { name: "Open this revision on Wikidata" })).toHaveAttribute("title", "25");
  });

  it("omits the revision number when no date is available (legacy fallback)", () => {
    render(
      <SourceCitation
        url={url}
        revision={1304966710}
        locator={locator}
        locale="pt-BR"
        messages={getMessages("pt-BR")}
      />,
    );
    expect(screen.getByText("Wikipédia em inglês, no resumo do artigo.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/revisão\s+\d/);
    expect(screen.getByRole("link")).toHaveAttribute("href", url);
    expect(screen.getByRole("link")).toHaveAttribute("title", "1304966710");
  });

  it("omits the revision number in English when no date is available", () => {
    render(
      <SourceCitation
        url={url}
        revision={1304966710}
        locale="en"
        messages={getMessages("en")}
      />,
    );
    expect(screen.getByText("English Wikipedia.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/revision\s+\d/);
    expect(screen.getByRole("link")).toHaveAttribute("title", "1304966710");
  });

  it("shows a safe label for a locator it does not know, and keeps the locator on data-locator", () => {
    render(
      <SourceCitation
        url={url}
        revision={1}
        revisionTimestamp={timestamp}
        locator="section:History/para=3"
        locale="pt-BR"
        messages={getMessages("pt-BR")}
      />,
    );
    const date = formatCalendarDate("2025-11-15", "pt-BR");
    expect(screen.getByText(`Wikipédia em inglês (versão de ${date}), no trecho citado.`)).toBeInTheDocument();
    expect(screen.getByRole("link")).toHaveAttribute("title", "1");
    expect(screen.getByRole("link").closest(".source-citation")).toHaveAttribute("data-locator", "section:History/para=3");
    expect(screen.queryByText(/section:History/)).not.toBeInTheDocument();
  });

  it("puts extra text between the citation and the link", () => {
    const date = formatCalendarDate("2025-11-15", "pt-BR");
    render(
      <SourceCitation
        url="https://www.wikidata.org/wiki/Q1"
        revision={9}
        revisionTimestamp={timestamp}
        locator="claims/P264/x"
        locale="pt-BR"
        messages={getMessages("pt-BR")}
      >
        {" Referência citada: jype.com."}
      </SourceCitation>,
    );
    const citation = screen.getByRole("link").closest(".source-citation")!;
    expect(citation).toHaveTextContent(
      `Wikidata (versão de ${date}), na declaração "gravadora". Referência citada: jype.com. Abrir esta revisão no Wikidata`,
    );
  });

  it("does not link an unsafe URL and names the fallback site instead", () => {
    render(
      <SourceCitation
        url="javascript:alert(1)"
        revision={2}
        revisionTimestamp={timestamp}
        locator="p. 2"
        fallbackSite="upstream"
        locale="pt-BR"
        messages={getMessages("pt-BR")}
      />,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    const date = formatCalendarDate("2025-11-15", "pt-BR");
    expect(screen.getByText(`upstream (versão de ${date}), no trecho citado.`)).toHaveAttribute("title", "p. 2");
  });

  it("names the project of an https URL with credentials, which it does not link", () => {
    const pt = getMessages("pt-BR");
    const withCredentials = "https://user:secret@en.wikipedia.org/w/index.php?oldid=3";
    const date = formatCalendarDate("2025-11-15", "pt-BR");
    render(
      <SourceCitation
        url={withCredentials}
        revision={3}
        revisionTimestamp={timestamp}
        locator={locator}
        fallbackSite={projectSite(withCredentials, pt)}
        locale="pt-BR"
        messages={pt}
      />,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText(`Wikipédia (versão de ${date}), no resumo do artigo.`)).toHaveAttribute("title", locator);
    expect(document.body.textContent).not.toContain("secret");
  });

  it("names the linked site in words and falls back for a URL it does not link", () => {
    const pt = getMessages("pt-BR");
    expect(citedSite(url, "Wikipédia", pt)).toBe("Wikipédia em inglês");
    expect(citedSite("https://user@www.wikidata.org/wiki/Q1", "Wikidata", pt)).toBe("Wikidata");
    expect(citedSite("invalid", undefined, pt)).toBeUndefined();
    expect(projectSite("https://www.ygfamily.com/tour", pt)).toBeUndefined();
  });

  it("leaves out a missing revision or locator", () => {
    render(<SourceCitation url={url} revision={null} locale="en" messages={getMessages("en")} />);
    expect(screen.getByText("English Wikipedia.")).toBeInTheDocument();
    expect(screen.getByRole("link")).not.toHaveAttribute("title");
  });
});
