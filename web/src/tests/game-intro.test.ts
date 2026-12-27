// @vitest-environment node
// The Astro container renders .astro files only in the node environment.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { experimental_AstroContainer as AstroContainer } from "astro/container";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import GameIntro from "../components/GameIntro.astro";

const SRC = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(SRC, path), "utf-8");

// Pages whose game card is 64rem (.game-card--wide, or the map card, which
// takes the whole .page-shell) pass `wide` so the intro shares its left edge.
const GAME_PAGES: Record<string, boolean> = {
  "pages/pt-br/grid.astro": true,
  "pages/en/grid.astro": true,
  "pages/pt-br/conexoes.astro": true,
  "pages/en/connections.astro": true,
  "pages/pt-br/adivinhe.astro": true,
  "pages/en/guess.astro": true,
  "pages/pt-br/caca-palavras.astro": true,
  "pages/en/word-search.astro": true,
  "pages/pt-br/mapa.astro": true,
  "pages/en/map.astro": true,
  "pages/pt-br/linha-do-tempo.astro": true,
  "pages/en/timeline.astro": true,
  "pages/pt-br/codigo/index.astro": true,
  "pages/en/code/index.astro": true,
  "pages/pt-br/cruzadinha.astro": true,
  "pages/en/crossword.astro": true,
  "pages/pt-br/palavras-conectadas.astro": true,
  "pages/en/strands.astro": true,
};

function ruleBody(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  if (match?.[1] === undefined) throw new Error(`missing rule ${selector}`);
  return match[1];
}

describe("GameIntro page shell", () => {
  it.each(Object.entries(GAME_PAGES))("%s renders one GameIntro and no other h1", (path, wide) => {
    const page = read(path);
    expect(page.match(/<GameIntro\b/g)).toHaveLength(1);
    expect(page).not.toMatch(/<h1\b/);
    const intro = page.slice(page.indexOf("<GameIntro"), page.indexOf("/>", page.indexOf("<GameIntro")));
    expect(/\bwide(\s|=\{true\}|\/?>)/.test(intro)).toBe(wide);
  });

  it.each(["pages/pt-br/index.astro", "pages/en/index.astro"])("%s opens on the hub, whose island holds the only h1", (path) => {
    const page = read(path);
    expect(page.match(/<HomeHub\b/g)).toHaveLength(1);
    expect(page).not.toMatch(/<GameIntro\b|<h1\b/);
  });

  it.each([false, true])("renders wide=%s as the title, one support line and How to play holding the intro", async (wide) => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(GameIntro, {
      props: {
        kicker: "9 squares and 9 guesses",
        title: "Title",
        intro: "One sentence.",
        howToPlayTitle: "How to play",
        howToPlaySteps: ["First", "Second"],
        wide,
      },
    });
    const doc = new JSDOM(html).window.document;
    const section = doc.querySelector("section.intro")!;
    expect(section.classList.contains("intro--wide")).toBe(wide);
    expect(section.classList.contains("intro--with-help")).toBe(true);
    expect(section.getAttribute("aria-labelledby")).toBe("page-title");
    const headings = doc.querySelectorAll("h1");
    expect(headings).toHaveLength(1);
    expect(headings[0]!.id).toBe("page-title");
    expect([...section.children].map((node) => node.className || node.tagName)).toEqual(["H1", "intro-meta"]);
    const meta = section.querySelector(".intro-meta")!;
    expect([...meta.children].map((node) => node.className)).toEqual(["kicker", "how-to-play"]);
    expect(meta.querySelector(".kicker")!.textContent).toBe("9 squares and 9 guesses");
    const details = section.querySelector("details.how-to-play")!;
    expect(details.hasAttribute("open")).toBe(false);
    const summary = details.firstElementChild!;
    expect(summary.tagName).toBe("SUMMARY");
    expect(summary.className).toBe("btn btn-tertiary btn-sm");
    expect(details.querySelector(".how-to-play-lead")!.textContent).toBe("One sentence.");
    expect(details.querySelector(".how-to-play-panel")!.getAttribute("data-reduced-motion")).toBe("fade");
    expect(details.querySelectorAll("li")).toHaveLength(2);
    expect(section.querySelectorAll(".intro-text")).toHaveLength(0);
  });

  it("leaves How to play out when there are no steps and shows the intro under the title", async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(GameIntro, {
      props: { kicker: "Archive", title: "Title", intro: "One sentence." },
    });
    const doc = new JSDOM(html).window.document;
    expect(doc.querySelector("details")).toBeNull();
    expect(doc.querySelector("section.intro")!.classList.contains("intro--with-help")).toBe(false);
    expect(doc.querySelector(".intro-text")!.textContent).toBe("One sentence.");
  });

  it("omits the kicker and intro-meta when neither kicker nor How to play is set", async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(GameIntro, {
      props: { title: "Arquivo das Conexões de K-pop", intro: "Escolha um dia." },
    });
    const doc = new JSDOM(html).window.document;
    expect(doc.querySelector(".kicker")).toBeNull();
    expect(doc.querySelector(".intro-meta")).toBeNull();
    expect(doc.querySelector(".intro-text")!.textContent).toBe("Escolha um dia.");
  });

  it("keeps a notice visible next to How to play", async () => {
    const container = await AstroContainer.create();
    const html = await container.renderToString(GameIntro, {
      props: { kicker: "Archive", title: "Title", notice: "Free play.", howToPlayTitle: "How to play", howToPlaySteps: ["First"] },
    });
    const doc = new JSDOM(html).window.document;
    const notice = doc.querySelector(".intro-notice")!;
    expect(notice.textContent).toBe("Free play.");
    expect(notice.closest("details")).toBeNull();
  });

  it("gives the intro the width of the card under it, left-aligned", () => {
    const base = read("styles/base.css");
    const components = read("styles/components.css");
    const intro = ruleBody(base, ".intro");
    expect(intro).toContain("max-width: var(--game-max);");
    expect(intro).not.toMatch(/text-align:\s*center/);
    expect(ruleBody(base, ".intro--wide")).toContain("max-width: var(--game-max-wide);");
    expect(ruleBody(components, ".game-card")).toContain("max-width: var(--game-max);");
    expect(ruleBody(components, ".game-card--wide")).toContain("max-width: var(--game-max-wide);");
  });

  it("keeps intro-meta tall enough when How to play is present without a kicker", async () => {
    const base = read("styles/base.css");
    expect(ruleBody(base, ".intro--with-help .intro-meta")).toContain(
      "min-height: var(--intro-help-height);",
    );

    const container = await AstroContainer.create();
    const html = await container.renderToString(GameIntro, {
      props: {
        title: "Title",
        intro: "One sentence.",
        howToPlayTitle: "How to play",
        howToPlaySteps: ["First"],
      },
    });
    const doc = new JSDOM(html).window.document;
    const section = doc.querySelector("section.intro")!;
    expect(section.classList.contains("intro--with-help")).toBe(true);
    expect(doc.querySelector(".kicker")).toBeNull();
    expect(doc.querySelector(".intro-meta")).not.toBeNull();
    expect(doc.querySelector("details.how-to-play")).not.toBeNull();
  });
});
