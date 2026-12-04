import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fixture from "../tests/fixtures/name-guess.daily.json";
import { nameGuessArchiveReserve, nameGuessDailyReserve } from "./name-guess-reserve";

let dir: string;

function board(file: string, referenceDate: string) {
  const target = join(dir, file);
  mkdirSync(join(target, ".."), { recursive: true });
  writeFileSync(target, JSON.stringify({ ...fixture, reference_date: referenceDate }));
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "name-guess-reserve-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("nameGuessDailyReserve", () => {
  it("usa o tabuleiro principal quando ele é o do dia do build", () => {
    board("name-guess.daily.json", "2026-12-03");
    board("next/name-guess.daily.json", "2026-12-04");
    expect(nameGuessDailyReserve("2026-12-03", dir)).toMatchObject({ wordLength: fixture.word_length, maxAttempts: fixture.max_attempts, referenceDate: "2026-12-03" });
  });

  it("usa o next/ quando o principal é de ontem e o next/ é de hoje, como o cliente", () => {
    board("name-guess.daily.json", "2026-12-03");
    board("next/name-guess.daily.json", "2026-12-04");
    expect(nameGuessDailyReserve("2026-12-04", dir)?.referenceDate).toBe("2026-12-04");
  });

  it("ignora um next/ do futuro e um next/ inválido", () => {
    board("name-guess.daily.json", "2026-12-02");
    board("next/name-guess.daily.json", "2026-12-04");
    expect(nameGuessDailyReserve("2026-12-03", dir)?.referenceDate).toBe("2026-12-02");
    writeFileSync(join(dir, "next/name-guess.daily.json"), "{}");
    expect(nameGuessDailyReserve("2026-12-04", dir)?.referenceDate).toBe("2026-12-02");
  });

  it("devolve undefined sem tabuleiro, e o carregamento cai no tamanho padrão", () => {
    expect(nameGuessDailyReserve("2026-12-03", dir)).toBeUndefined();
  });
});

describe("hasHints", () => {
  it("marca a reserva com pista só quando o tabuleiro traz pistas", () => {
    board("name-guess.2026-11-28.json", "2026-11-28");
    const withHints = { ...fixture, reference_date: "2026-11-29", target: { ...fixture.target, clues: { ...fixture.target.clues, hints: [{ text: { "pt-BR": "Pista.", en: "Hint." }, evidence: fixture.target.evidence }] } } };
    writeFileSync(join(dir, "name-guess.2026-11-29.json"), JSON.stringify(withHints));
    expect(nameGuessArchiveReserve("2026-11-28", dir)?.hasHints).toBe(false);
    expect(nameGuessArchiveReserve("2026-11-29", dir)?.hasHints).toBe(true);
  });
});

describe("nameGuessArchiveReserve", () => {
  it("lê o tabuleiro datado do dia do arquivo", () => {
    board("name-guess.2026-11-28.json", "2026-11-28");
    expect(nameGuessArchiveReserve("2026-11-28", dir)?.referenceDate).toBe("2026-11-28");
    expect(nameGuessArchiveReserve("2026-11-29", dir)).toBeUndefined();
  });
});
