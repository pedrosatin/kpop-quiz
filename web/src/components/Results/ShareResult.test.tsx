import { describe, expect, it } from "vitest";
import { formatDuration, formatSquares, generateShareText } from "./ShareResult";
import { getMessages } from "../../i18n/catalog";

const ptMessages = getMessages("pt-BR");
const enMessages = getMessages("en");
const PT_URL = "https://kpopquiz.online/pt-br/?s=quiz";
const EN_URL = "https://kpopquiz.online/en/?s=quiz";

const baseProps = {
  correctCount: 8,
  totalQuestions: 10,
  results: [true, true, true, true, false, true, true, true, true, false],
  playMode: "standard" as const,
  cluesUsedCount: 1,
  elapsedSeconds: 222,
  messages: ptMessages,
  locale: "pt-BR" as const,
};

describe("ShareResult helper functions", () => {
  it("formats duration correctly into mm:ss", () => {
    expect(formatDuration(0)).toBe("00:00");
    expect(formatDuration(42)).toBe("00:42");
    expect(formatDuration(222)).toBe("03:42");
    expect(formatDuration(3600)).toBe("60:00");
  });

  it("formats squares in blocks of 5", () => {
    expect(formatSquares([])).toBe("");
    expect(formatSquares([true, true, true])).toBe("■■■");
    expect(formatSquares([true, true, true, true, false, true, true, true, true, false])).toBe("■■■■□ ■■■■□");
  });

  it("generates spoiler-free share text matching the PT-BR specification", () => {
    const text = generateShareText({
      ...baseProps,
      messages: ptMessages,
      locale: "pt-BR",
    });

    const expected = `K-pop Quiz 8/10\n■■■■□ ■■■■□\nPadrão · 1 pista · 03:42\n${PT_URL}`;
    expect(text).toBe(expected);

    expect(text).not.toContain("TWICE");
    expect(text).not.toContain("BTS");
    expect(text).not.toContain("pergunta");
    expect(text).not.toContain("resposta");
  });

  it("generates spoiler-free share text matching the EN specification", () => {
    const text = generateShareText({
      ...baseProps,
      messages: enMessages,
      locale: "en",
    });

    const expected = `K-pop Quiz 8/10\n■■■■□ ■■■■□\nStandard · 1 clue · 03:42\n${EN_URL}`;
    expect(text).toBe(expected);
  });

  it("handles plural clues and different play modes", () => {
    const textPt = generateShareText({
      correctCount: 6,
      totalQuestions: 10,
      results: [true, false, true, false, true, false, true, true, true, false],
      playMode: "assisted",
      cluesUsedCount: 3,
      elapsedSeconds: 150,
      messages: ptMessages,
      locale: "pt-BR",
    });
    expect(textPt).toContain("Assistido · 3 pistas · 02:30");

    const textEn = generateShareText({
      correctCount: 10,
      totalQuestions: 10,
      results: Array(10).fill(true),
      playMode: "expert",
      cluesUsedCount: 0,
      elapsedSeconds: 85,
      messages: enMessages,
      locale: "en",
    });
    expect(textEn).toContain("Expert · 0 clues · 01:25");
  });

  it("opens daily share text with the challenge number and keeps free play without #N", () => {
    const textPt = generateShareText({
      ...baseProps,
      dailyDate: "2026-09-18",
    });
    expect(textPt).toBe(`K-pop Quiz #1 · Quiz\n8/10\n■■■■□ ■■■■□\nPadrão · 1 pista · 03:42\n${PT_URL}`);

    const textEn = generateShareText({
      ...baseProps,
      messages: enMessages,
      locale: "en",
      dailyDate: "2026-09-18",
    });
    expect(textEn).toBe(`K-pop Quiz #1 · Quiz\n8/10\n■■■■□ ■■■■□\nStandard · 1 clue · 03:42\n${EN_URL}`);

    const free = generateShareText({ ...baseProps });
    expect(free.startsWith("K-pop Quiz 8/10\n")).toBe(true);
    expect(free).not.toMatch(/K-pop Quiz #\d+/);
  });
});
