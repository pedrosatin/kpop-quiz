import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function extractAstroStyleBlocks(source: string): string[] {
  return [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((match) => {
    const linesBeforeStyle = source.slice(0, match.index).split("\n").length - 1;
    return "\n".repeat(linesBeforeStyle) + match[1]!;
  });
}

export function readAstroStyles(srcDir: string): { file: string; css: string }[] {
  return globSync("**/*.astro", { cwd: srcDir }).sort().flatMap((file) => {
    const source = readFileSync(join(srcDir, file), "utf8");
    return extractAstroStyleBlocks(source).map((css) => ({ file, css }));
  });
}
