import { describe, expect, it } from "vitest";
import { hyphenParts } from "./no-break-hyphen";

const kept = (text: string) => hyphenParts(text).filter((part) => part.keep).map((part) => part.text);

describe("hyphenParts", () => {
  it.each([
    ["Quiz de mapa de K-pop: BLACKPINK", ["K-pop:"]],
    ["Como jogar o Código de grupos de K-pop", ["K-pop"]],
    ["SHIN WON-HO", ["WON-HO"]],
    ["Super Junior-L.S.S.", ["Junior-L.S.S."]],
    ["Pré-estreia 2024-2025", ["Pré-estreia", "2024-2025"]],
  ])("keeps the hyphenated words of %s together", (text, words) => {
    expect(kept(text)).toEqual(words);
  });

  it.each(["4 - 2", "-5", "fim -", "Linha do Tempo", ""])("keeps nothing in %j", (text) => {
    expect(kept(text)).toEqual([]);
  });

  it("lets a word too long for a phone line break as before", () => {
    expect(kept("Supercalifragilistic-expialidocious")).toEqual([]);
  });

  it("returns the text unchanged when the parts are joined", () => {
    for (const text of ["Quiz de mapa de K-pop: BLACKPINK", "SHIN WON-HO", "a - b", "K-pop K-pop"]) {
      expect(hyphenParts(text).map((part) => part.text).join("")).toBe(text);
    }
  });
});
