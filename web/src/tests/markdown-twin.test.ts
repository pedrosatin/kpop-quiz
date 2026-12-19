import { describe, expect, it } from "vitest";
import { findMarkdownTwinFailures } from "../../scripts/markdown-twin.mjs";

const REVISION = "https://en.wikipedia.org/w/index.php?curid=1&amp;oldid=2";

const footer = (sources: string) =>
  `<footer><p>${sources} · <a href="/en/privacy/">Privacy</a> · <a href="https://example.com">Author</a></p></footer>`;

const GAME_HTML = `
  <link rel="icon" href="/kpop-quiz/favicon.svg">
  <section class="intro intro--wide"><h1>K-pop <span>Map</span></h1><ol><li>Pick a country.</li></ol></section>
  <div class="game-about"><section><h2>FAQ</h2><div><h3>Is it free?</h3><p>Yes, it&#39;s free.</p></div></section></div>
  <section class="platform-overview"><h3><a href="/kpop-quiz/en/timeline/">Timeline</a></h3><p>Order the events.</p></section>
  ${footer("Natural Earth map · public domain.")}`;

const GAME_MARKDOWN = `# K-pop Map

1. Pick a country.

## FAQ

### Is it free?

Yes, it's free.

### [Timeline](https://kpopquiz.online/en/timeline/)

Order the events.

---

Natural Earth map · public domain.
`;

const GROUP_HTML = `
  <section class="intro"><h1>Group</h1></section>
  <article data-testid="group-page-body"><astro-island><p>Loading</p></astro-island>
  <p>Han and Felix are members.</p>
  <ul><li><span>Formed in 2017</span> <a href="${REVISION}">revision 2</a></li>
  <li><span>Label: JYP</span> <a href="${REVISION}">revision 2</a></li></ul>
  <ul><li>Han</li><li>Felix</li></ul></article>
  ${footer('Data: <a href="https://www.wikidata.org/">Wikidata · CC0</a>')}`;

const GROUP_MARKDOWN = `# Group

Han and Felix are members.

- Formed in 2017 [revision 2](https://en.wikipedia.org/w/index.php?curid=1&oldid=2)
- Label: JYP [revision 2](https://en.wikipedia.org/w/index.php?curid=1&oldid=2)

- Han
- Felix

Data: [Wikidata · CC0](https://www.wikidata.org/)
`;

describe("findMarkdownTwinFailures", () => {
  it("accepts Markdown that carries the whole static page", () => {
    expect(findMarkdownTwinFailures(GAME_HTML, GAME_MARKDOWN)).toEqual([]);
    expect(findMarkdownTwinFailures(GROUP_HTML, GROUP_MARKDOWN)).toEqual([]);
  });

  it.each([
    ["the title", "# K-pop Map"],
    ["a how-to-play step", "Pick a country."],
    ["a FAQ answer", "Yes, it's free."],
    ["a related game description", "Order the events."],
    ["the footer sources", "Natural Earth map · public domain."],
  ])("reports %s missing from the Markdown", (_, text) => {
    expect(findMarkdownTwinFailures(GAME_HTML, GAME_MARKDOWN.replace(text, ""))).not.toEqual([]);
  });

  it("reports one fact that links another revision while the others keep the right one", () => {
    expect(findMarkdownTwinFailures(GROUP_HTML, GROUP_MARKDOWN.replace("oldid=2", "oldid=3"))).toContain(
      'lost "Formed in 2017 [revision 2](https://en.wikipedia.org/w/index.php?curid=1&oldid=2)"',
    );
  });

  it("reports a list item that is only mentioned in another paragraph", () => {
    expect(findMarkdownTwinFailures(GROUP_HTML, GROUP_MARKDOWN.replace("- Han\n", ""))).toEqual(['lost "Han"']);
  });

  it("reports a sentence the page does not show", () => {
    expect(findMarkdownTwinFailures(GROUP_HTML, `${GROUP_MARKDOWN}\nFelix was born in 1999.\n`)).toEqual([
      'has a line the page does not show: "Felix was born in 1999."',
    ]);
  });

  it("reports an internal link under another base path", () => {
    expect(findMarkdownTwinFailures(GAME_HTML.replace("/kpop-quiz/en/", "/wrong/en/"), GAME_MARKDOWN)).not.toEqual([]);
  });

  it("reports a license that links elsewhere", () => {
    expect(findMarkdownTwinFailures(GROUP_HTML, GROUP_MARKDOWN.replace("www.wikidata.org", "example.com"))).not.toEqual([]);
  });

  it("reports a page whose static region is gone", () => {
    expect(findMarkdownTwinFailures(GAME_HTML.replace("platform-overview", "other"), GAME_MARKDOWN)).toEqual([
      "the page lacks a static region to compare (intro, text, games or footer sources)",
    ]);
  });
});
