import { isIntersectionGrid, type IntersectionGrid } from "../lib/quiz-types";
import { dailyReferenceDate, isMissingDailyResponse } from "./daily-artifact";
import { loadArchiveBoard } from "./archive-loader";
import { withCurrentFormationLabels } from "./grid-legacy-labels";
import { isGridPublication, isPublicationDate, type GridPublication } from "./grid-publication";
import { preferredDailyOrigin, preferredDailyPath } from "./published-daily-dates";

export class GridArtifactError extends Error {
  constructor(public readonly kind: "missing" | "invalid") {
    super(`Grid artifact ${kind}`);
  }
}

async function readPublication(url: string, today: string): Promise<GridPublication | null> {
  const response = await fetch(url, { cache: "no-store" });
  if (isMissingDailyResponse(response)) return null;
  if (!response.ok) throw new GridArtifactError("invalid");
  const value: unknown = await response.json();
  if (!isGridPublication(value) || value.reference_date !== today) throw new GridArtifactError("invalid");
  return value;
}

async function readGrid(url: string): Promise<IntersectionGrid | null> {
  const response = await fetch(url, { cache: "no-store" });
  if (isMissingDailyResponse(response)) return null;
  if (!response.ok) throw new GridArtifactError("invalid");
  const payload: unknown = await response.json();
  if (!isIntersectionGrid(payload)) throw new GridArtifactError("invalid");
  return payload;
}

function admitted(grid: IntersectionGrid | null, authority: GridPublication | null, today: string): grid is IntersectionGrid {
  if (!grid || grid.reference_date > today) return false;
  if (!authority) return true;
  return grid.grid_id === authority.grid_id && grid.reference_date === authority.grid_reference_date;
}

async function loadAuthority(root: string, day: string, today: string): Promise<GridPublication | null> {
  const marker = `grid-publication.${day}.json?d=${today}`;
  const baked = preferredDailyPath(`grid-publication.${day}.json`, today);
  if (baked) {
    const fromBaked = await readPublication(`${root}${baked}?d=${today}`, day);
    if (fromBaked) return fromBaked;
  }
  return await readPublication(root + marker, day)
    ?? await readPublication(`${root}next/${marker}`, day);
}

function finishGrid(
  selected: IntersectionGrid,
  selectedAuthority: GridPublication | null,
  today: string,
): LoadedIntersectionGrid {
  return {
    ...withCurrentFormationLabels(selected),
    corrected: selectedAuthority?.reference_date === today && selectedAuthority.replaces.length > 0,
    challengeDate: today,
  };
}

async function tryBakedGrid(
  root: string,
  authority: GridPublication | null,
  today: string,
): Promise<LoadedIntersectionGrid | null> {
  try {
    const origin = preferredDailyOrigin(today);
    if (!origin) return null;
    const grid = origin === "next"
      ? await readGrid(`${root}next/grid.daily.json`)
      : await readGrid(`${root}grid.daily.json?d=${today}`);
    const selectedAuthority = await authorityForGrid(root, grid, authority, today);
    if (!admitted(grid, selectedAuthority, today) || !grid || grid.reference_date !== today) return null;
    return finishGrid(grid, selectedAuthority, today);
  } catch {
    return null;
  }
}

async function authorityForGrid(root: string, grid: IntersectionGrid | null, authority: GridPublication | null, today: string) {
  if (!grid || grid.reference_date >= today) return authority;
  const origin = await loadAuthority(root, grid.reference_date, today);
  if (origin && !admitted(grid, origin, today)) return origin;
  return authority ?? origin;
}

async function selectFresherGrid(options: {
  root: string;
  selected: IntersectionGrid | null;
  selectedAuthority: GridPublication | null;
  authority: GridPublication | null;
  today: string;
}): Promise<{ selected: IntersectionGrid | null; selectedAuthority: GridPublication | null }> {
  const { root, selected, selectedAuthority, authority, today } = options;
  if (selected && selected.reference_date >= today) return { selected, selectedAuthority };
  try {
    const next = await readGrid(`${root}next/grid.daily.json`);
    const nextAuthority = await authorityForGrid(root, next, authority, today);
    if (admitted(next, nextAuthority, today) && (!selected || next.reference_date > selected.reference_date)) {
      return { selected: next, selectedAuthority: nextAuthority };
    }
  } catch (error) {
    if (!selected && authority) throw error;
  }
  return { selected, selectedAuthority };
}

export type LoadedIntersectionGrid = IntersectionGrid & {
  corrected: boolean;
  challengeDate: string;
};

export async function loadIntersectionGrid(
  baseUrl?: string,
  today: string = dailyReferenceDate(),
): Promise<LoadedIntersectionGrid> {
  try {
    if (!isPublicationDate(today)) throw new GridArtifactError("invalid");
    const base = baseUrl ?? import.meta.env.BASE_URL;
    const root = `${base.endsWith("/") ? base : `${base}/`}data/`;
    const authority = await loadAuthority(root, today, today);
    if (authority?.grid_id === null) throw new GridArtifactError("missing");
    const baked = await tryBakedGrid(root, authority, today);
    if (baked) return baked;
    const current = await readGrid(`${root}grid.daily.json?d=${today}`);
    const currentAuthority = await authorityForGrid(root, current, authority, today);
    const initial = admitted(current, currentAuthority, today) ? current : null;
    const fresher = await selectFresherGrid({
      root,
      selected: initial,
      selectedAuthority: currentAuthority,
      authority,
      today,
    });
    if (!fresher.selected) throw new GridArtifactError("missing");
    return finishGrid(fresher.selected, fresher.selectedAuthority, today);
  } catch (error) {
    if (error instanceof GridArtifactError) throw error;
    throw new GridArtifactError("invalid");
  }
}

export async function loadIntersectionGridArchive(
  date: string,
  baseUrl?: string,
): Promise<LoadedIntersectionGrid> {
  const grid = await loadArchiveBoard("grid", date, isIntersectionGrid, GridArtifactError, baseUrl);
  return {
    ...withCurrentFormationLabels(grid),
    corrected: false,
    challengeDate: date,
  };
}
