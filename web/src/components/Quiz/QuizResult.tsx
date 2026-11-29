import { Feedback } from "../Feedback/Feedback";
import type { RefObject } from "preact";
import type { Locale, PlayMode, QuizSession } from "../../lib/quiz-types";
import type {  Messages  } from "../../i18n/catalog-types";
import type { QuestionResult } from "./types";
import { ScoreSummary } from "../Results/ScoreSummary";
import { generateShareText } from "../Results/ShareResult";
import { ReviewAnswers } from "../Results/ReviewAnswers";
import { EndActions, END_ACTION_LINK } from "../Results/EndActions";
import { quizScoreReading } from "./score-reading";

export interface QuizResultProps {
  score: number;
  messages: Messages;
  locale: Locale;
  headingRef?: RefObject<HTMLHeadingElement>;
  /** Play again; the daily theme offers the next daily game instead. */
  onRestart: () => void;
  totalQuestions?: number;
  correctCount?: number;
  elapsedSeconds?: number;
  cluesUsedCount?: number;
  playMode?: PlayMode;
  history?: QuestionResult[];
  /** Per-question hit list when rendering a compact saved daily result without full history. */
  results?: boolean[];
  dailyDate?: string | null | undefined;
  feedbackEligible?: boolean;
  /** Notice above the actions (e.g. replay will repeat the only ten questions). */
  notice?: string | undefined;
  /** On the daily result, opens the general quiz setup in place of Play again. */
  onPlayGeneral?: (() => void) | undefined;
  /**
   * On the finished daily result: opens the general setup without restoring a
   * saved general round, so the player can change mode.
   */
  onOpenSetup?: (() => void) | undefined;
  /** On the finished daily result: where a general round in this language stopped. */
  generalNote?: string | undefined;
  /** Overrides the default home-quiz share URL (used by group landing pages). */
  shareUrl?: string | undefined;
  /** The round played, for the wrong-answer report: its id and the sources of its questions. */
  session?: Pick<QuizSession, "session_id" | "questions"> | undefined;
}

function quizEndLinks({
  dailyDate,
  messages,
  onRestart,
  onOpenSetup,
  onPlayGeneral,
}: Pick<QuizResultProps, "dailyDate" | "messages" | "onRestart" | "onOpenSetup" | "onPlayGeneral">) {
  if (!dailyDate) {
    return (
      <button class={END_ACTION_LINK} type="button" onClick={onRestart}>
        {messages.restart}
      </button>
    );
  }
  if (!onOpenSetup && !onPlayGeneral) return undefined;
  return (
    <>
      {onOpenSetup ? (
        <button class={END_ACTION_LINK} type="button" data-testid="quiz-open-setup" onClick={onOpenSetup}>
          {messages.quizOpenSetup}
        </button>
      ) : null}
      {onPlayGeneral ? (
        <button class={END_ACTION_LINK} type="button" data-testid="quiz-play-general" onClick={onPlayGeneral}>
          {messages.quizPlayGeneral}
        </button>
      ) : null}
    </>
  );
}

export function QuizResult({
  score,
  messages,
  locale,
  headingRef,
  onRestart,
  totalQuestions,
  correctCount,
  elapsedSeconds = 0,
  cluesUsedCount,
  playMode = "standard",
  history = [],
  results: savedResults,
  dailyDate,
  feedbackEligible = true,
  notice,
  onPlayGeneral,
  onOpenSetup,
  generalNote,
  shareUrl,
  session,
}: QuizResultProps) {
  const total = totalQuestions ?? (history.length > 0 ? history.length : 10);
  const correct = correctCount ?? history.filter((h) => h.isCorrect).length;
  const clues = cluesUsedCount ?? history.reduce((acc, h) => acc + h.cluesUsedCount, 0);
  const results = savedResults ?? history.map((h) => h.isCorrect);
  const shareText = generateShareText({
    correctCount: correct,
    totalQuestions: total,
    results,
    playMode,
    cluesUsedCount: clues,
    elapsedSeconds,
    messages,
    locale,
    dailyDate,
    ...(shareUrl !== undefined ? { shareUrl } : {}),
  });

  return (
    <section id="quiz" class="game-card game-card--wide result quiz-result" data-testid="game-result" aria-labelledby="result-heading">
      <div class="quiz-result-summary">
        <h2
          id="result-heading"
          class="result-title"
          data-feedback="result"
          {...(headingRef ? { ref: headingRef } : {})}
          tabIndex={-1}
        >
          {messages.resultTitle}
        </h2>
        <ScoreSummary
          correctCount={correct}
          totalQuestions={total}
          score={score}
          elapsedSeconds={elapsedSeconds}
          cluesUsedCount={clues}
          messages={messages}
        >
          <p class="quiz-score-reading" data-testid="quiz-score-reading">
            {quizScoreReading(messages, correct, total)}
          </p>
        </ScoreSummary>
        {notice && <p class="game-actions-message" role="status" data-testid="quiz-replay-notice">{notice}</p>}
        {generalNote && (
          <p class="quiz-daily-done-note" role="status" data-testid="quiz-daily-done-general-note">
            {generalNote}
          </p>
        )}
        <EndActions
          locale={locale}
          messages={messages}
          shareText={shareText}
          analytics={{ game: "quiz", locale, mode: playMode, daily: dailyDate ? "yes" : "no" }}
          report={{
            game: "quiz",
            referenceDate: dailyDate ?? session?.questions[0]?.reference_date,
            puzzleId: session?.session_id,
            sources: session?.questions.flatMap((question) => question.evidence.map((item) => item.source_url)),
          }}
          daily={dailyDate ? { game: "quiz", referenceDate: dailyDate } : undefined}
          links={quizEndLinks({ dailyDate, messages, onRestart, onOpenSetup, onPlayGeneral })}
          announce
          fallbackRows={3}
        />
      </div>
      {feedbackEligible && <Feedback locale={locale} />}
      <ReviewAnswers items={history} messages={messages} />
    </section>
  );
}
