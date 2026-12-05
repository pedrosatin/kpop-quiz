import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function readAstroStyles(srcDir: string): { file: string; css: string }[] {
  return globSync("**/*.astro", { cwd: srcDir }).flatMap((file) => {
    const source = readFileSync(join(srcDir, file), "utf8");
    return [...source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((match) => ({
      file,
      css: "\n".repeat(source.slice(0, match.index).split("\n").length - 1) + match[1]!,
    }));
  });
}
