import { describe, expect, it } from "vitest";
import { findMarkdownTwinFailures } from "../../scripts/markdown-twin.mjs";

const SITE_PATHS = ["/en/", "/en/timeline/"];
const REVISION = "https://en.wikipedia.org/w/index.php?curid=1&amp;oldid=2";

const footer = (sources: string) =>
  `<footer><p>${sources} · <a href="/en/privacy/">Privacy</a> · <a href="https://example.com">Author</a></p></footer>`;

const GAME_HTML = `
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
  <ul><li><span>Formed in 2017</span> <a href="${REVISION}">revision 2</a></li></ul></article>
  ${footer('Data: <a href="https://www.wikidata.org/">Wikidata · CC0</a>')}`;

const GROUP_MARKDOWN = `# Group

- Formed in 2017 [revision 2](https://en.wikipedia.org/w/index.php?curid=1&oldid=2)

Data: [Wikidata · CC0](https://www.wikidata.org/)
`;

const failuresOf = (html: string, markdown: string) => findMarkdownTwinFailures(html, markdown, SITE_PATHS);

describe("findMarkdownTwinFailures", () => {
  it("accepts Markdown that carries the whole static page", () => {
    expect(failuresOf(GAME_HTML, GAME_MARKDOWN)).toEqual([]);
    expect(failuresOf(GROUP_HTML, GROUP_MARKDOWN)).toEqual([]);
  });

  it.each([
    ["the title", "# K-pop Map"],
    ["a how-to-play step", "Pick a country."],
    ["a FAQ answer", "Yes, it's free."],
    ["a related game description", "Order the events."],
    ["the footer sources", "Natural Earth map · public domain."],
  ])("reports %s missing from the Markdown", (_, text) => {
    expect(failuresOf(GAME_HTML, GAME_MARKDOWN.replace(text, ""))).not.toEqual([]);
  });

  it("reports a fact that links another revision", () => {
    expect(failuresOf(GROUP_HTML, GROUP_MARKDOWN.replace("oldid=2", "oldid=3"))).toEqual([
      'lost the link "revision 2" to https://en.wikipedia.org/w/index.php?curid=1&oldid=2',
    ]);
  });

  it("reports a license that links elsewhere", () => {
    expect(failuresOf(GROUP_HTML, GROUP_MARKDOWN.replace("www.wikidata.org", "example.com"))).toHaveLength(1);
  });

  it("reports a page whose static region is gone", () => {
    expect(failuresOf(GAME_HTML.replace("platform-overview", "other"), GAME_MARKDOWN)).toEqual([
      "the page lacks a static region to compare (intro, text, games or footer sources)",
    ]);
  });
});
