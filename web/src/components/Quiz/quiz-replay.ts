import { QuizArtifactError } from "../../data/session-loader";
import { CatalogSelectionError, selectCatalogRound, type CatalogRound } from "../../data/catalog-session";
import { clearQuizProgress } from "./storage";
import { catalogLoadedRound, loadPublished, loadRound } from "./quiz-load";
import { isCatalogMissing } from "./quiz-resume";
import { applyRound, computeDeadline, progressConfig, resetRound } from "./quiz-round-state";
import type { QuizPlayContext } from "./types";
import { freshRoundProgress, type QuizProgressOverrides } from "./useQuizProgress";

function replayPublishedRound(ctx: QuizPlayContext, extra: QuizProgressOverrides = {}): void {
  const { match, analytics, timerSeconds, persistProgress } = ctx;
  const startedAt = Date.now();
  match.startTimeRef.current = startedAt;
  const nextDeadline = computeDeadline(timerSeconds);
  resetRound(ctx, match.session?.questions.length ?? 0, "question.ready", nextDeadline);
  match.persistReadyRef.current = true;
  analytics.start();
  match.focusQuestionRef.current = true;
  persistProgress("question.ready", { ...freshRoundProgress(nextDeadline, startedAt), ...extra });
}

function beginReplayedRound({ match, analytics }: QuizPlayContext): number {
  const startedAt = Date.now();
  match.startTimeRef.current = startedAt;
  analytics.start();
  match.focusQuestionRef.current = true;
  match.persistReadyRef.current = true;
  return startedAt;
}

function applyCatalogReplay(ctx: QuizPlayContext, round: CatalogRound): void {
  const loaded = catalogLoadedRound(ctx, round);
  applyRound(ctx, loaded, "question.ready");
  const startedAt = beginReplayedRound(ctx);
  ctx.persistProgress("question.ready", {
    ...freshRoundProgress(computeDeadline(ctx.timerSeconds), startedAt),
    session: round.session,
    sessionSource: "catalog",
    replayNotice: loaded.replayStatus,
  });
}

function replayFromPublished(ctx: QuizPlayContext, request: number): void {
  const { match } = ctx;
  loadPublished(ctx, request, "legacy-repeats", "question.ready", true)
    .then(() => {
      if (request !== match.loadRequestRef.current) return;
      beginReplayedRound(ctx);
    })
    .catch((error: unknown) => {
      if (request !== match.loadRequestRef.current) return;
      match.setState(error instanceof QuizArtifactError ? error.kind : "invalid");
    });
}

function handleReplayFailure(ctx: QuizPlayContext, request: number, error: unknown): void {
  const { match } = ctx;
  if (request !== match.loadRequestRef.current) return;
  if (error instanceof CatalogSelectionError && error.kind === "unavailable") {
    match.setState("unavailable");
    return;
  }
  if (isCatalogMissing(error)) {
    replayFromPublished(ctx, request);
    return;
  }
  match.setState("invalid");
}

export function retryRound(ctx: QuizPlayContext): void {
  const { match } = ctx;
  if (match.replayRequestRef.current === match.loadRequestRef.current) replayCatalogRound(ctx);
  else loadRound(ctx);
}

function replayCatalogRound(ctx: QuizPlayContext): void {
  const { locale, settings: { playMode, decades }, match } = ctx;
  const request = ++match.loadRequestRef.current;
  match.replayRequestRef.current = request;
  match.setState("loading");
  selectCatalogRound({
    locale, playMode, decades,
    previousSemanticIds: match.session?.questions.map((question) => question.semantic_id) ?? null,
  })
    .then((round) => {
      if (request !== match.loadRequestRef.current) return;
      applyCatalogReplay(ctx, round);
    })
    .catch((error: unknown) => handleReplayFailure(ctx, request, error));
}

/**
 * Daily keeps the published day session. Legacy published rounds (catalog
 * absent) reset the same ten with the legacy repeat notice. Catalog-backed
 * general quiz draws a new set; a missing catalog on restart falls back to
 * legacy with the same notice as load.
 */
export function restartRound(ctx: QuizPlayContext): void {
  const { settings, match } = ctx;
  if (settings.persist) {
    clearQuizProgress(progressConfig(ctx));
  }
  match.setResumeNotice(null);
  if (settings.theme === "daily") {
    replayPublishedRound(ctx);
    return;
  }
  if (!settings.persist) {
    match.setReplayStatus(null);
    replayPublishedRound(ctx);
    return;
  }
  if (match.sessionSource !== "catalog") {
    match.setReplayStatus("legacy-repeats");
    replayPublishedRound(ctx, { replayNotice: "legacy-repeats" });
    return;
  }
  replayCatalogRound(ctx);
}
