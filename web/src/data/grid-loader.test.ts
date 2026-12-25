import { afterEach, describe, expect, it, vi } from "vitest";
import { GridArtifactError, loadIntersectionGrid } from "./grid-loader";
import { staleDailyDate } from "./daily-artifact";
import { isIntersectionGrid } from "../lib/quiz-types";
import validGrid from "../tests/fixtures/grid.daily.json";
import { setPublishedDailyDatesForTests } from "./published-daily-dates";
import { guardAfterChange, guardRows, withoutEachField, type GuardCase } from "../test/guard-table";
import legacyMain from "../tests/fixtures/grid.published-legacy-20261026.json";
import legacyNext from "../tests/fixtures/grid.published-legacy-20261027.json";

function stubLegacy(fetch: (url: string, options?: RequestInit) => Promise<Response>) {
  vi.stubGlobal("fetch", vi.fn((url: string, options?: RequestInit) => url.includes("grid-publication.")
    ? Promise.resolve(new Response(null, { status: 404 })) : fetch(url, options)));
}

describe("published intersection grid loader and validator", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    setPublishedDailyDatesForTests(null);
  });

  it("validates a compliant intersection grid payload", () => {
    expect(isIntersectionGrid(validGrid)).toBe(true);
  });

  it("loads a validated grid below Astro base path", async () => {
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>().mockResolvedValue(new Response(JSON.stringify(validGrid)));
    stubLegacy(fetch);

    const result = await loadIntersectionGrid("/base", validGrid.reference_date);
    expect(result.schema_version).toBe("kpop-intersection-grid-v1");
    expect(result.cells).toHaveLength(9);
    expect(result.challengeDate).toBe(validGrid.reference_date);
    expect(fetch).toHaveBeenCalledWith(`/base/data/grid.daily.json?d=${validGrid.reference_date}`, { cache: "no-store" });
  });

  it("keeps a reused grid from an earlier day and stamps today's challenge date", async () => {
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (url: string) =>
      url.includes("/next/")
        ? new Response(null, { status: 404 })
        : new Response(JSON.stringify(validGrid), { headers: { "content-type": "application/json" } })
    );
    stubLegacy(fetch);

    const result = await loadIntersectionGrid("/", "2099-01-01");
    expect(result.reference_date).toBe(validGrid.reference_date);
    expect(result.challengeDate).toBe("2099-01-01");
    expect(fetch).toHaveBeenCalledWith("/data/grid.daily.json?d=2099-01-01", { cache: "no-store" });
    // The loader never marks a reused board stale; the challenge date is today (ADR 047).
    expect(staleDailyDate(result)).toBeUndefined();
  });

  it("shows a reused legacy grid with the formation wording and keeps its identity", async () => {
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (url: string) =>
      url.includes("/next/")
        ? new Response(null, { status: 404 })
        : new Response(JSON.stringify(legacyMain), { headers: { "content-type": "application/json" } })
    );
    stubLegacy(fetch);

    const result = await loadIntersectionGrid("/", "2026-10-28");
    expect(result.reference_date).toBe("2026-10-26");
    expect(result.grid_id).toBe(legacyMain.grid_id);
    expect(result.col_criteria.map((c) => c.id)).toEqual(legacyMain.col_criteria.map((c) => c.id));
    expect(result.col_criteria.map((c) => c.label.en)).toEqual(["Formed in the 2000s", "Formed in the 2010s", "5 or fewer members"]);
    // The wording change keeps the shape the schema validates.
    const { corrected, challengeDate, ...shown } = result;
    expect(corrected).toBe(false);
    expect(challengeDate).toBe("2026-10-28");
    expect(isIntersectionGrid(shown)).toBe(true);
  });

  it("shows a legacy grid served from next/ the same way", async () => {
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (url: string) =>
      url.includes("/next/")
        ? new Response(JSON.stringify(legacyNext), { headers: { "content-type": "application/json" } })
        : new Response(JSON.stringify(legacyMain), { headers: { "content-type": "application/json" } })
    );
    stubLegacy(fetch);

    const result = await loadIntersectionGrid("/", "2026-10-27");
    expect(result.reference_date).toBe("2026-10-27");
    expect(result.grid_id).toBe(legacyNext.grid_id);
    expect(result.col_criteria.map((c) => c.label["pt-BR"])).toEqual([
      "6 ou mais integrantes", "4 ou menos integrantes", "Formado nos anos 2010",
    ]);
  });

  it("does not turn an invalid legacy-worded grid into a valid one", async () => {
    const broken = { ...structuredClone(legacyMain), grid_id: "not-a-hash" };
    stubLegacy(vi.fn(async () => new Response(JSON.stringify(broken), { headers: { "content-type": "application/json" } })));
    await expect(loadIntersectionGrid("/", "2026-10-28")).rejects.toEqual(new GridArtifactError("invalid"));
  });

  it("treats the host's HTML fallback as a missing artifact", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
      new Response("<!DOCTYPE html><html></html>", { headers: { "content-type": "text/html; charset=utf-8" } })
    ));
    await expect(loadIntersectionGrid()).rejects.toEqual(new GridArtifactError("missing"));
  });

  it("distinguishes a missing artifact with 404", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    await expect(loadIntersectionGrid()).rejects.toEqual(new GridArtifactError("missing"));
  });

  it("falls back to data/next/ when root artifact is 404 and next reference date matches today", async () => {
    const today = validGrid.reference_date;
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (url: string) =>
      url.includes("/next/")
        ? new Response(JSON.stringify(validGrid), { headers: { "content-type": "application/json" } })
        : new Response(null, { status: 404 })
    );
    stubLegacy(fetch);

    const result = await loadIntersectionGrid("/base", today);
    expect(result.schema_version).toBe("kpop-intersection-grid-v1");
    expect(result.reference_date).toBe(today);
    expect(result.challengeDate).toBe(today);
    expect(fetch).toHaveBeenCalledWith(`/base/data/grid.daily.json?d=${today}`, { cache: "no-store" });
    expect(fetch).toHaveBeenCalledWith("/base/data/next/grid.daily.json", { cache: "no-store" });
  });

  it("falls through to data/ when the preferred next/ publication marker is 500", async () => {
    const today = validGrid.reference_date;
    setPublishedDailyDatesForTests({ main: today, next: today });
    const marker = {
      schema_version: "kpop-grid-publication-v1",
      reference_date: today,
      grid_reference_date: today,
      grid_id: validGrid.grid_id,
      replaces: [] as string[],
    };
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (url: string) => {
      if (url.includes("/next/grid-publication.")) {
        return new Response(null, { status: 500 });
      }
      if (url.includes("/next/grid.daily.json")) {
        return new Response(null, { status: 500 });
      }
      if (url.includes("grid-publication.")) {
        return new Response(JSON.stringify(marker), { headers: { "content-type": "application/json" } });
      }
      if (url.includes("grid.daily.json")) {
        return new Response(JSON.stringify(validGrid), { headers: { "content-type": "application/json" } });
      }
      return new Response(null, { status: 404 });
    });
    vi.stubGlobal("fetch", fetch);
    const result = await loadIntersectionGrid("/base", today);
    expect(result.grid_id).toBe(validGrid.grid_id);
    expect(result.challengeDate).toBe(today);
    expect(fetch).toHaveBeenCalledWith(`/base/data/grid-publication.${today}.json?d=${today}`, { cache: "no-store" });
    expect(fetch).toHaveBeenCalledWith(`/base/data/grid.daily.json?d=${today}`, { cache: "no-store" });
  });

  it("falls back to data/next/ when root artifact returns HTML fallback", async () => {
    const today = validGrid.reference_date;
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (url: string) =>
      url.includes("/next/")
        ? new Response(JSON.stringify(validGrid), { headers: { "content-type": "application/json" } })
        : new Response("<!DOCTYPE html><html></html>", { headers: { "content-type": "text/html; charset=utf-8" } })
    );
    stubLegacy(fetch);

    const result = await loadIntersectionGrid("/base", today);
    expect(result.reference_date).toBe(today);
  });

  it("throws missing when both root artifact and next/ return 404", async () => {
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>().mockResolvedValue(new Response(null, { status: 404 }));
    stubLegacy(fetch);

    await expect(loadIntersectionGrid("/base", "2026-03-30")).rejects.toEqual(
      new GridArtifactError("missing")
    );
    expect(fetch).toHaveBeenCalledWith("/base/data/grid.daily.json?d=2026-03-30", { cache: "no-store" });
    expect(fetch).toHaveBeenCalledWith("/base/data/next/grid.daily.json", { cache: "no-store" });
  });

  it("does not prematurely serve future grid from next/ when root artifact is 404", async () => {
    const futureGrid = structuredClone(validGrid);
    futureGrid.reference_date = "2026-03-31";
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (url: string) =>
      url.includes("/next/")
        ? new Response(JSON.stringify(futureGrid), { headers: { "content-type": "application/json" } })
        : new Response(null, { status: 404 })
    );
    stubLegacy(fetch);

    await expect(loadIntersectionGrid("/base", "2026-03-30")).rejects.toEqual(
      new GridArtifactError("missing")
    );
    expect(fetch).toHaveBeenCalledWith("/base/data/grid.daily.json?d=2026-03-30", { cache: "no-store" });
    expect(fetch).toHaveBeenCalledWith("/base/data/next/grid.daily.json", { cache: "no-store" });
  });

  it("throws missing when root artifact is 404 and next/ has invalid schema", async () => {
    const invalidGrid = { not: "a valid grid" };
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (url: string) =>
      url.includes("/next/")
        ? new Response(JSON.stringify(invalidGrid), { headers: { "content-type": "application/json" } })
        : new Response(null, { status: 404 })
    );
    stubLegacy(fetch);

    await expect(loadIntersectionGrid("/base", "2026-03-30")).rejects.toEqual(
      new GridArtifactError("missing")
    );
  });

  it("throws missing when root artifact is 404 and next/ has malformed JSON", async () => {
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (url: string) =>
      url.includes("/next/")
        ? new Response("{ malformed", { headers: { "content-type": "application/json" } })
        : new Response(null, { status: 404 })
    );
    stubLegacy(fetch);

    await expect(loadIntersectionGrid("/base", "2026-03-30")).rejects.toEqual(
      new GridArtifactError("missing")
    );
  });

  it("throws missing when root artifact is 404 and next/ fetch throws a network error", async () => {
    const fetch = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>(async (url: string) => {
      if (url.includes("/next/")) {
        throw new Error("Network offline");
      }
      return new Response(null, { status: 404 });
    });
    stubLegacy(fetch);

    await expect(loadIntersectionGrid("/base", "2026-03-30")).rejects.toEqual(
      new GridArtifactError("missing")
    );
  });

  it("rejects non-ok HTTP responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("error", { status: 500 })));
    await expect(loadIntersectionGrid()).rejects.toEqual(new GridArtifactError("invalid"));
  });

  it("rejects malformed JSON at the browser boundary", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{")));
    await expect(loadIntersectionGrid()).rejects.toEqual(new GridArtifactError("invalid"));
  });

  it("rejects a grid with invalid schema version", () => {
    const invalid = structuredClone(validGrid) as Record<string, unknown>;
    invalid.schema_version = "kpop-intersection-grid-v2";
    expect(isIntersectionGrid(invalid)).toBe(false);
  });

  it("rejects a grid with missing cells", () => {
    const invalid = structuredClone(validGrid);
    invalid.cells = invalid.cells.slice(0, 8);
    expect(isIntersectionGrid(invalid)).toBe(false);
  });

  it("rejects a grid with duplicate cell coordinates", () => {
    const invalid = structuredClone(validGrid);
    invalid.cells[1]!.row_index = 0;
    invalid.cells[1]!.col_index = 0;
    expect(isIntersectionGrid(invalid)).toBe(false);
  });

  it("rejects a grid with invalid candidate QID", () => {
    const invalid = structuredClone(validGrid);
    invalid.candidate_pool[0]!.id = "invalid-qid";
    expect(isIntersectionGrid(invalid)).toBe(false);
  });

  it("rejects wrong dimensions and repeated criteria or candidates", () => {
    const cases: ((grid: typeof validGrid) => void)[] = [
      (grid) => { (grid as { dimensions: unknown }).dimensions = { rows: 3, cols: 4 }; },
      (grid) => { grid.row_criteria[1]!.id = grid.row_criteria[0]!.id; },
      (grid) => { grid.col_criteria[1]!.id = grid.col_criteria[0]!.id; },
      (grid) => { grid.candidate_pool.push(structuredClone(grid.candidate_pool[0]!)); },
    ];
    for (const change of cases) {
      const invalid = structuredClone(validGrid);
      change(invalid);
      expect(isIntersectionGrid(invalid)).toBe(false);
    }
  });

  it("accepts candidates with or without search aliases, and rejects malformed ones", () => {
    const withAliases = structuredClone(validGrid) as { candidate_pool: Record<string, unknown>[] };
    expect(withAliases.candidate_pool[0]).not.toHaveProperty("aliases");
    expect(isIntersectionGrid(withAliases)).toBe(true);
    withAliases.candidate_pool[0]!.aliases = ["SNSD", "소녀시대"];
    expect(isIntersectionGrid(withAliases)).toBe(true);
    for (const aliases of ["SNSD", [""], [" "], [1], ["SNSD", "SNSD"]]) {
      const invalid = structuredClone(withAliases);
      invalid.candidate_pool[0]!.aliases = aliases;
      expect(isIntersectionGrid(invalid)).toBe(false);
    }
  });

  it("rejects a grid when a cell references a QID not in candidate pool", () => {
    const invalid = structuredClone(validGrid);
    invalid.cells[0]!.valid_entity_ids = ["Q999999999"];
    expect(isIntersectionGrid(invalid)).toBe(false);
  });

  it("rejects an invalid reference date", () => {
    const invalid = structuredClone(validGrid);
    invalid.reference_date = "2026-02-30";
    expect(isIntersectionGrid(invalid)).toBe(false);
  });

  it("rejects when fetch throws a network error", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network offline")));
    await expect(loadIntersectionGrid()).rejects.toEqual(new GridArtifactError("invalid"));
  });
});

const GRID_CASES: GuardCase<typeof validGrid>[] = [
  ["the fixture", () => {}, true],
  ["an extra key", (g) => { Object.assign(g, { extra: 1 }); }, false],
  ...withoutEachField([
    "schema_version", "grid_id", "dataset_version", "reference_date", "dimensions",
    "row_criteria", "col_criteria", "cells", "candidate_pool",
  ]),
  ["a short grid id", (g) => { g.grid_id = "abc"; }, false],
  ["a numeric dataset version", (g) => { Object.assign(g, { dataset_version: 1 }); }, false],
  ["a reference date before year 100", (g) => { g.reference_date = "0099-01-01"; }, false],
  ["dimensions with an extra key", (g) => { Object.assign(g.dimensions, { extra: 1 }); }, false],
  ["dimensions as text", (g) => { Object.assign(g.dimensions, { rows: "3" }); }, false],
  ["dimensions that are a list", (g) => { Object.assign(g, { dimensions: [3, 3] }); }, false],
  ["two row criteria", (g) => { g.row_criteria.pop(); }, false],
  ["a criterion with an empty id", (g) => { g.row_criteria[0]!.id = ""; }, false],
  ["a criterion of an unknown category", (g) => { g.row_criteria[0]!.category = "debut_year"; }, false],
  ["a criterion with an extra key", (g) => { Object.assign(g.row_criteria[0]!, { extra: 1 }); }, false],
  ["a label with an empty Portuguese text", (g) => { g.row_criteria[0]!.label["pt-BR"] = ""; }, false],
  ["a label with a blank Portuguese text", (g) => { g.row_criteria[0]!.label["pt-BR"] = " "; }, true],
  ["a label with an extra key", (g) => { Object.assign(g.row_criteria[0]!.label, { es: "x" }); }, false],
  ["a column criterion of an unknown category", (g) => { g.col_criteria[2]!.category = "debut_year"; }, false],
  ["four column criteria", (g) => { g.col_criteria.push(structuredClone(g.col_criteria[0]!)); }, false],
  ["no candidate", (g) => { g.candidate_pool = []; }, false],
  ["a candidate with an empty name", (g) => { g.candidate_pool[0]!.canonical_name = ""; }, false],
  ["a candidate with an empty English name", (g) => { g.candidate_pool[0]!.names.en = ""; }, false],
  ["a candidate with an extra key", (g) => { Object.assign(g.candidate_pool[0]!, { extra: 1 }); }, false],
  ["a candidate with no alias", (g) => { Object.assign(g.candidate_pool[0]!, { aliases: [] }); }, true],
  ["a candidate with a blank alias", (g) => { Object.assign(g.candidate_pool[0]!, { aliases: ["  "] }); }, false],
  ["a cell in row 3", (g) => { g.cells[0]!.row_index = 3; }, false],
  ["a cell in row -1", (g) => { g.cells[0]!.row_index = -1; }, false],
  ["a cell in a fractional row", (g) => { g.cells[0]!.row_index = 0.5; }, false],
  ["a cell in column 3", (g) => { g.cells[0]!.col_index = 3; }, false],
  ["a cell with no answer", (g) => { g.cells[0]!.valid_entity_ids = []; }, false],
  ["a cell with a repeated answer", (g) => { g.cells[0]!.valid_entity_ids.push(g.cells[0]!.valid_entity_ids[0]!); }, false],
  ["a cell with an extra key", (g) => { Object.assign(g.cells[0]!, { extra: 1 }); }, false],
  ["a cell without evidence", (g) => { g.cells[0]!.evidence = []; }, false],
  ["cell evidence revision 0", (g) => { g.cells[0]!.evidence[0]!.revision_id = 0; }, false],
  ["cell evidence revision 1", (g) => { g.cells[0]!.evidence[0]!.revision_id = 1; }, true],
  ["cell evidence with an empty fact id", (g) => { g.cells[0]!.evidence[0]!.fact_base_id = ""; }, false],
  ["cell evidence with an empty locator", (g) => { g.cells[0]!.evidence[0]!.locator = ""; }, false],
  ["cell evidence with an empty source key", (g) => { g.cells[0]!.evidence[0]!.source_key = ""; }, false],
  ["cell evidence with an extra key", (g) => { Object.assign(g.cells[0]!.evidence[0]!, { extra: 1 }); }, false],
  ["cell evidence with an http source", (g) => { g.cells[0]!.evidence[0]!.source_url = "http://www.wikidata.org/"; }, false],
];

describe("isIntersectionGrid fields", () => {
  it.each(guardRows(GRID_CASES))("with $label: accepted is $accepted", ({ change, accepted }) => {
    expect(guardAfterChange(validGrid, change, isIntersectionGrid)).toBe(accepted);
  });
});
