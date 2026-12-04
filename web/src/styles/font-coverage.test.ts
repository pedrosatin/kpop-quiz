// @vitest-environment node
import fs from "node:fs";
import path from "node:path";
import { brotliDecompressSync } from "node:zlib";
import { describe, expect, it } from "vitest";

const fontsDir = path.resolve(__dirname, "../../public/fonts");

const KNOWN_TAGS = [
  "cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ",
  "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS",
  "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc",
  "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop",
  "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill",
];

function woff2Tables(file: string): Map<string, Buffer> {
  const data = fs.readFileSync(file);
  expect(data.toString("latin1", 0, 4)).toBe("wOF2");
  const numTables = data.readUInt16BE(12);
  const compressedSize = data.readUInt32BE(20);
  let offset = 48;
  const base128 = () => {
    let value = 0;
    for (let i = 0; i < 5; i++) {
      const byte = data[offset++]!;
      value = value * 128 + (byte & 0x7f);
      if (!(byte & 0x80)) return value;
    }
    throw new Error("bad UIntBase128");
  };
  const entries: Array<{ tag: string; length: number }> = [];
  for (let i = 0; i < numTables; i++) {
    const flags = data[offset++]!;
    const tag = (flags & 0x3f) === 0x3f ? data.toString("latin1", offset, (offset += 4)) : KNOWN_TAGS[flags & 0x3f]!;
    const version = flags >> 6;
    const origLength = base128();
    const transformed = tag === "glyf" || tag === "loca" ? version === 0 : version !== 0;
    entries.push({ tag, length: transformed ? base128() : origLength });
  }
  const stream = brotliDecompressSync(data.subarray(offset, offset + compressedSize));
  const tables = new Map<string, Buffer>();
  let at = 0;
  for (const entry of entries) {
    tables.set(entry.tag, stream.subarray(at, at + entry.length));
    at += entry.length;
  }
  return tables;
}

function codePoints(file: string): Set<number> {
  const cmap = woff2Tables(file).get("cmap")!;
  const points = new Set<number>();
  const count = cmap.readUInt16BE(2);
  for (let i = 0; i < count; i++) {
    const start = cmap.readUInt32BE(4 + i * 8 + 4);
    const format = cmap.readUInt16BE(start);
    if (format === 12) {
      const groups = cmap.readUInt32BE(start + 12);
      for (let g = 0; g < groups; g++) {
        const from = cmap.readUInt32BE(start + 16 + g * 12);
        const to = cmap.readUInt32BE(start + 20 + g * 12);
        for (let cp = from; cp <= to; cp++) points.add(cp);
      }
    } else if (format === 4) {
      const segments = cmap.readUInt16BE(start + 6) / 2;
      const ends = start + 14;
      const starts = ends + segments * 2 + 2;
      for (let s = 0; s < segments; s++) {
        const end = cmap.readUInt16BE(ends + s * 2);
        for (let cp = cmap.readUInt16BE(starts + s * 2); cp <= end && cp !== 0xffff; cp++) points.add(cp);
      }
    }
  }
  return points;
}

const REQUIRED = "áàâãäçéèêëíìîïñóòôõöúùûüßæøÁÉÍÓÚÑÖ ōŌūŪăĂșȘțȚłŁ ← → ↑ ↓ − ∞ ≤ ≥ · – — … “ ” ’ € ÷ ×";

describe("self-hosted font coverage", () => {
  it.each([
    "bricolage-grotesque/BricolageGrotesque-latin-wght.woff2",
    "dm-sans/DMSans-latin-wght.woff2",
  ])("%s covers Latin Extended-A, arrows and the math signs the games print", (file) => {
    const points = codePoints(path.join(fontsDir, file));
    const missing = [...REQUIRED.replace(/ /g, "")].filter((char) => !points.has(char.codePointAt(0)!));
    expect(missing).toEqual([]);
  });
});
