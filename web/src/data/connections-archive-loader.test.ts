import { afterEach, describe, expect, it, vi } from "vitest";
import { ConnectionsArtifactError, loadConnectionsArchivePuzzle } from "./connections-loader";
import validPuzzle from "../tests/fixtures/connections.daily.json";

describe("archived Connections board loader", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("loads the dated board of the day below the base path", async () => {
    const fetchMock = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>().mockResolvedValue(new Response(JSON.stringify(validPuzzle)));
    vi.stubGlobal("fetch", fetchMock);
    const board = await loadConnectionsArchivePuzzle(validPuzzle.reference_date, "/base/");
    expect(board.puzzle_id).toBe(validPuzzle.puzzle_id);
    expect(fetchMock).toHaveBeenCalledWith(`/base/data/connections.${validPuzzle.reference_date}.json`);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports a day the host does not have as missing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 404 })));
    await expect(loadConnectionsArchivePuzzle("2026-09-10")).rejects.toEqual(new ConnectionsArtifactError("missing"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>", { headers: { "content-type": "text/html" } })));
    await expect(loadConnectionsArchivePuzzle("2026-09-10")).rejects.toEqual(new ConnectionsArtifactError("missing"));
  });

  it("refuses a board of another date, an invalid board and an invalid date", async () => {
    vi.stubGlobal("fetch", vi.fn().mockImplementation(async () => new Response(JSON.stringify(validPuzzle))));
    await expect(loadConnectionsArchivePuzzle("2026-09-18")).rejects.toEqual(new ConnectionsArtifactError("invalid"));
    await expect(loadConnectionsArchivePuzzle("2026-02-30")).rejects.toEqual(new ConnectionsArtifactError("invalid"));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ schema_version: "x" }))));
    await expect(loadConnectionsArchivePuzzle(validPuzzle.reference_date)).rejects.toEqual(
      new ConnectionsArtifactError("invalid"),
    );
  });
});
