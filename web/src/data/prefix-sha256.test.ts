// @vitest-environment node
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { compareDigests, prefixSha256 } from "./prefix-sha256";

const reference = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");
const hex = (digest: DataView) => Buffer.from(new Uint8Array(digest.buffer)).toString("hex");

describe("prefixSha256", () => {
  it("matches the FIPS 180-4 vectors", () => {
    expect(hex(prefixSha256("")(""))).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(hex(prefixSha256("a")("bc"))).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });

  it("matches SHA-256 for every prefix and suffix length around the block edges", () => {
    const lengths = Array.from({ length: 131 }, (_, length) => length);
    const mismatches = lengths.flatMap((prefixLength) => {
      const prefix = "p".repeat(prefixLength);
      const rank = prefixSha256(prefix);
      return lengths
        .filter((length) => hex(rank("s".repeat(length))) !== reference(prefix + "s".repeat(length)))
        .map((length) => [prefixLength, length]);
    });
    expect(mismatches).toEqual([]);
  });

  it("hashes text as UTF-8 and keeps no state between suffixes", () => {
    const rank = prefixSha256("일곱\x1f");
    const first = rank("ação 🎤");
    expect(hex(first)).toBe(reference("일곱\x1fação 🎤"));
    rank("x".repeat(200));
    rank("x".repeat(40));
    expect(hex(rank("ação 🎤"))).toBe(reference("일곱\x1fação 🎤"));
  });

  it("sorts digests in the order of their hex strings", () => {
    const rank = prefixSha256("order");
    const digests = Array.from({ length: 500 }, (_, index) => rank(String(index)));
    const expected = digests.map(hex).sort((a, b) => (a < b ? -1 : 1));
    expect([...digests].sort(compareDigests).map(hex)).toEqual(expected);
  });

  it("breaks a tie in the first word with the next one, unsigned", () => {
    const low = new DataView(Uint8Array.of(7, 7, 7, 7, 0, 0, 0, 1).buffer);
    const high = new DataView(Uint8Array.of(7, 7, 7, 7, 255, 0, 0, 0).buffer);
    expect(compareDigests(low, high)).toBeLessThan(0);
    expect(compareDigests(high, low)).toBeGreaterThan(0);
    expect(compareDigests(low, low)).toBe(0);
  });
});
