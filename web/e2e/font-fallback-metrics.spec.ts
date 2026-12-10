import { expect, test } from "@playwright/test";
import { joinBaseUrl } from "../src/lib/join-base-url";

test.use({ launchOptions: { args: ["--font-render-hinting=none"] } });

const PAGES = [
  "/pt-br/", "/pt-br/grid/", "/pt-br/conexoes/", "/pt-br/adivinhe/", "/pt-br/caca-palavras/",
  "/pt-br/mapa/", "/pt-br/linha-do-tempo/", "/pt-br/palavras-conectadas/", "/pt-br/cruzadinha/", "/pt-br/codigo/",
  "/pt-br/privacidade/",
  "/en/", "/en/grid/", "/en/connections/", "/en/guess/", "/en/word-search/",
  "/en/map/", "/en/timeline/", "/en/strands/", "/en/crossword/", "/en/code/",
];

const FACES = [
  { family: "DM Sans", fallback: "DM Sans Fallback Arial", weights: "regular" },
  { family: "DM Sans", fallback: "DM Sans Fallback Arial", weights: "bold" },
  { family: "Bricolage Grotesque", fallback: "Bricolage Grotesque Fallback Arial", weights: "bold" },
] as const;

test("the Arial fallback faces have the width of the web fonts on the interface text", async ({ page, baseURL }) => {
  const runs: Array<{ family: string; text: string; weight: number }> = [];
  for (const path of PAGES) {
    await page.goto(joinBaseUrl(baseURL!, path), { waitUntil: "networkidle" });
    await page.evaluate(() => document.fonts.ready);
    runs.push(...await page.evaluate(() => {
      const found: Array<{ family: string; text: string; weight: number }> = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const text = node.textContent?.replace(/\s+/g, " ").trim();
        const style = node.parentElement && getComputedStyle(node.parentElement);
        if (!text || !style || style.fontStyle !== "normal") continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        if (!range.getClientRects().length) continue;
        const family = style.fontFamily.match(/^"([^"]+)"/)?.[1];
        if (family === "DM Sans" || family === "Bricolage Grotesque") found.push({ family, text, weight: Number(style.fontWeight) });
      }
      return found;
    }));
  }

  const ratios = await page.evaluate(async ({ runs, faces }) => {
    const context = document.createElement("canvas").getContext("2d")!;
    const width = (font: string, text: string) => {
      context.font = font;
      return context.measureText(text).width;
    };
    const probe = "Hamburgefonstiv 0123456789";
    const missing = width('100px "No Such Font"', probe);
    if (["Arial", "Liberation Sans"].every((name) => width(`100px "${name}"`, probe) === missing)) return null;
    return Promise.all(faces.map(async (face) => {
      const bold = face.weights === "bold";
      await document.fonts.load(`${bold ? 700 : 400} 16px "${face.fallback}"`);
      let real = 0;
      let fallback = 0;
      for (const run of runs) {
        if (run.family !== face.family || (run.weight >= 550) !== bold) continue;
        real += width(`${run.weight} 100px "${face.family}"`, run.text);
        fallback += width(`${run.weight} 100px "${face.fallback}"`, run.text);
      }
      return { face: `${face.family} ${face.weights}`, ratio: fallback / real, measured: real };
    }));
  }, { runs, faces: FACES });

  test.skip(ratios === null, "neither Arial nor Liberation Sans is installed");
  for (const { face, ratio, measured } of ratios!) {
    expect(measured, `${face} has text on these pages`).toBeGreaterThan(0);
    expect(Math.abs(ratio - 1), `${face}: fallback width / real width = ${ratio.toFixed(4)}`).toBeLessThan(0.005);
  }
});
