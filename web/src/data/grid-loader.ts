import { isIntersectionGrid, type IntersectionGrid } from "../lib/quiz-types";
import { dailyReferenceDate, isMissingDailyResponse } from "./daily-artifact";
import { loadArchiveBoard } from "./archive-loader";
import { withCurrentFormationLabels } from "./grid-legacy-labels";
import { isGridPublication, isPublicationDate, type GridPublication } from "./grid-publication";
import { preferredDailyOrigin } from "./published-daily-dates";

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
  const origin = preferredDailyOrigin(today);
  if (origin === "next") {
    const fromNext = await readPublication(`${root}next/${marker}`, day);
    if (fromNext) return fromNext;
  }
  if (origin === "main") {
    const fromMain = await readPublication(root + marker, day);
    if (fromMain) return fromMain;
  }
  return await readPublication(root + marker, day)
    ?? await readPublication(`${root}next/${marker}`, day);
}

async function authorityForGrid(root: string, grid: IntersectionGrid | null, authority: GridPublication | null, today: string) {
  if (!grid || grid.reference_date >= today) return authority;
  const origin = await loadAuthority(root, grid.reference_date, today);
  if (origin && !admitted(grid, origin, today)) return origin;
  return authority ?? origin;
}

/** Board plus the publication day it is served as (ADR 047). */
export type LoadedIntersectionGrid = IntersectionGrid & {
  corrected: boolean;
  /** Publication day of this challenge; equals `reference_date` unless reused. */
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
    const origin = preferredDailyOrigin(today);
    const authority = await loadAuthority(root, today, today);
    if (authority?.grid_id === null) throw new GridArtifactError("missing");

    if (origin === "next") {
      try {
        const next = await readGrid(`${root}next/grid.daily.json`);
        const nextAuthority = await authorityForGrid(root, next, authority, today);
        if (admitted(next, nextAuthority, today) && next?.reference_date === today) {
          return {
            ...withCurrentFormationLabels(next),
            corrected: nextAuthority?.reference_date === today && nextAuthority.replaces.length > 0,
            challengeDate: today,
          };
        }
      } catch {
      }
    }

    if (origin === "main") {
      const current = await readGrid(`${root}grid.daily.json?d=${today}`);
      const currentAuthority = await authorityForGrid(root, current, authority, today);
      if (admitted(current, currentAuthority, today) && current.reference_date === today) {
        return {
          ...withCurrentFormationLabels(current),
          corrected: currentAuthority?.reference_date === today && currentAuthority.replaces.length > 0,
          challengeDate: today,
        };
      }
    }

    const current = await readGrid(`${root}grid.daily.json?d=${today}`);
    const currentAuthority = await authorityForGrid(root, current, authority, today);
    let selected = admitted(current, currentAuthority, today) ? current : null;
    let selectedAuthority = currentAuthority;
    if (!selected || selected.reference_date < today) {
      try {
        const next = await readGrid(`${root}next/grid.daily.json`);
        const nextAuthority = await authorityForGrid(root, next, authority, today);
        if (admitted(next, nextAuthority, today) && (!selected || next.reference_date > selected.reference_date)) {
          selected = next;
          selectedAuthority = nextAuthority;
        }
      } catch (error) {
        if (!selected && authority) throw error;
      }
    }
    if (!selected) throw new GridArtifactError("missing");
    return {
      ...withCurrentFormationLabels(selected),
      corrected: selectedAuthority?.reference_date === today && selectedAuthority.replaces.length > 0,
      challengeDate: today,
    };
  } catch (error) {
    if (error instanceof GridArtifactError) throw error;
    throw new GridArtifactError("invalid");
  }
}

/** Dated board of an archived day (`grid.<date>.json`). */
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
