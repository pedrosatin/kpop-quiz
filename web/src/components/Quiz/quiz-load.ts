import { QuizArtifactError, loadQuizSessionWithAvailability } from "../../data/session-loader";
import { CatalogArtifactError } from "../../data/catalog-loader";
import { CatalogSelectionError, selectCatalogRound, type CatalogRound } from "../../data/catalog-session";
import { loadQuizProgressSave } from "./storage";
import { isCatalogMissing, tryResumeCatalog, tryResumePublished } from "./quiz-resume";
import { applyRound, progressConfig, type LoadedRound } from "./quiz-round-state";
import type { QuizLoadContext, QuizMachineState, ReplayNotice } from "./types";
import type { QuizMatch } from "./useQuizMatch";

export function catalogLoadedRound(ctx: QuizLoadContext, round: CatalogRound): LoadedRound {
  return {
    session: round.session,
    availableDecades: round.availableDecades,
    decades: ctx.settings.decades,
    source: "catalog",
    replayStatus: round.status === "repeats" ? "repeats" : "ok",
  };
}

export async function loadPublished(
  ctx: QuizLoadContext,
  request: number,
  status: ReplayNotice = null,
  nextState: QuizMachineState = "setup",
  skipResume = false,
): Promise<void> {
  const { locale, settings, match } = ctx;
  const { session, availableDecades, decades } = await loadQuizSessionWithAvailability(
    locale,
    settings.playMode,
    settings.theme,
    undefined,
    settings.decades,
  );
  if (request !== match.loadRequestRef.current) return;
  const round: LoadedRound = { session, availableDecades, decades, source: "published", replayStatus: status };
  if (skipResume || nextState !== "setup") {
    applyRound(ctx, round, nextState);
    return;
  }
  tryResumePublished(ctx, round);
}

async function drawCatalogForSetup(
  ctx: QuizLoadContext,
  request: number,
  keepExistingSave = false,
): Promise<void> {
  const { locale, settings: { playMode, decades }, match } = ctx;
  try {
    const round = await selectCatalogRound({ locale, playMode, decades, avoidPrevious: false });
    if (request !== match.loadRequestRef.current) return;
    if (!keepExistingSave) {
      const existing = loadQuizProgressSave(progressConfig(ctx));
      if (existing.status === "ok" || existing.status === "legacy-elsewhere") {
        match.setResumeNotice("incompatible");
      }
    }
    applyRound(ctx, catalogLoadedRound(ctx, round));
  } catch (error) {
    if (request !== match.loadRequestRef.current) return;
    if (error instanceof CatalogSelectionError && error.kind === "unavailable") {
      match.setSession(null);
      match.setSessionSource("catalog");
      match.setReplayStatus(null);
      match.setState("unavailable");
      return;
    }
    if (isCatalogMissing(error)) {
      await loadPublished(ctx, request, "legacy-repeats", "setup", keepExistingSave);
      return;
    }
    throw error;
  }
}

async function loadCatalogRound(ctx: QuizLoadContext, request: number, skipResume = false): Promise<void> {
  const { match } = ctx;
  if (skipResume) return drawCatalogForSetup(ctx, request, true);
  const resumed = await tryResumeCatalog(ctx, request);
  if (request !== match.loadRequestRef.current || resumed) return;
  return drawCatalogForSetup(ctx, request);
}

function showLoadFailure(match: QuizMatch, request: number, error: unknown): void {
  if (request !== match.loadRequestRef.current) return;
  if (error instanceof CatalogSelectionError) {
    match.setState(error.kind === "unavailable" ? "unavailable" : "invalid");
    return;
  }
  if (error instanceof QuizArtifactError || error instanceof CatalogArtifactError) {
    match.setState(error.kind === "missing" ? "missing" : "invalid");
    return;
  }
  match.setState("invalid");
}

/**
 * Daily stays on the published session of the day. General quiz prefers the
 * validated catalog when published. Missing catalog → legacy published
 * sessions with an explicit repeat notice (operator decision 28/10/2026).
 * Corrupted catalog is a closed error with no unvalidated fallback.
 */
export function loadRound(ctx: QuizLoadContext): void {
  const { settings, match } = ctx;
  const request = ++match.loadRequestRef.current;
  if (match.state !== "setup") match.setState("loading");
  const skipResume = match.skipResumeRef.current;
  if (skipResume) match.skipResumeRef.current = false;
  const pending = settings.theme === "daily"
    ? loadPublished(ctx, request, null, "setup", skipResume)
    : loadCatalogRound(ctx, request, skipResume);
  void pending.catch((error: unknown) => showLoadFailure(match, request, error));
}
