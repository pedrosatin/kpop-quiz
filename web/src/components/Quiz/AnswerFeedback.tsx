import type { RefObject } from "preact";
import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Locale, QuizClue, QuizOption, QuizQuestion } from "../../lib/quiz-types";
import type {  Messages  } from "../../i18n/catalog-types";
import { AnswerFeedbackActions } from "./answer-feedback-actions";
import {
  AnswerFeedbackMessage,
  AnswerSummary,
  quizBarState,
  quizFeedbackKind,
} from "./answer-feedback-message";
import { AnswerFeedbackSource } from "./answer-feedback-source";
import { groupEvidence } from "./answer-evidence";

export { groupEvidence } from "./answer-evidence";
export { NEXT_GUARD_MS } from "./answer-feedback-constants";

export interface AnswerFeedbackProps {
  actionRef?: RefObject<HTMLButtonElement> | undefined;
  answered: boolean;
  canSubmit: boolean;
  isCorrect: boolean;
  timedOut: boolean;
  selectedOption: QuizOption | null;
  correctOption: QuizOption | null;
  explanation: string;
  evidence: QuizQuestion["evidence"];
  /** Clues the player saw; their sources are listed beside the answer's. */
  seenClues?: QuizClue[] | undefined;
  messages: Messages;
  locale?: Locale;
  isLastQuestion: boolean;
  onSubmit: () => void;
  onAdvance: () => void;
  onGiveUp?: (() => void) | undefined;
}

/**
 * The quiz action bar. Before an answer it holds the hint and Submit; after
 * it, the verdict, a toggle for the explanation and sources, and Next.
 * Only the message is a live region, so buttons and links are not announced.
 * The message is a keyboard-focusable scroll region on phones. The primary
 * button comes first, so Next takes the place of Submit; the sources toggle
 * and its panel follow it, so Tab goes from the toggle to its links and then
 * to give-up.
 * Mount it with a key per question so the sources start closed.
 */
export function AnswerFeedback({
  actionRef,
  answered,
  canSubmit,
  isCorrect,
  timedOut,
  selectedOption,
  correctOption,
  explanation,
  evidence,
  seenClues = [],
  messages,
  locale = "pt-BR",
  isLastQuestion,
  onSubmit,
  onAdvance,
  onGiveUp,
}: AnswerFeedbackProps) {
  const [sourceOpen, setSourceOpen] = useState(false);
  const sourceId = useId();
  const nextShownAt = useRef(0);
  const right = answered && isCorrect && !timedOut;
  const displayedEvidence = answered ? groupEvidence(evidence) : [];
  const displayedClues = answered
    ? seenClues.map((clue) => ({ text: clue.text, evidence: groupEvidence(clue.evidence) }))
    : [];

  useLayoutEffect(() => {
    if (answered) nextShownAt.current = performance.now();
  }, [answered]);

  const answers = !right && (
    <AnswerSummary
      timedOut={timedOut}
      selectedOption={selectedOption}
      correctOption={correctOption}
      messages={messages}
    />
  );

  const feedback = quizFeedbackKind(answered, right);

  return (
    <div
      class={`game-actions quiz-actions${quizBarState(answered, right)}`}
      {...(feedback ? { "data-feedback": feedback } : {})}
    >
      <div /* oxlint-disable-line jsx-a11y/no-noninteractive-tabindex -- a mensagem de status recebe foco para o leitor de tela ler o veredito */ class="game-actions-message" role="status" aria-live="polite" tabIndex={0}>
        <AnswerFeedbackMessage
          answered={answered}
          right={right}
          timedOut={timedOut}
          answers={answers}
          messages={messages}
        />
      </div>
      <div class="quiz-actions-buttons game-actions-buttons">
        <AnswerFeedbackActions
          answered={answered}
          canSubmit={canSubmit}
          isLastQuestion={isLastQuestion}
          actionRef={actionRef}
          nextShownAt={nextShownAt}
          messages={messages}
          onSubmit={onSubmit}
          onAdvance={onAdvance}
          onGiveUp={onGiveUp}
          source={answered && (
            <AnswerFeedbackSource
              sourceOpen={sourceOpen}
              sourceId={sourceId}
              answers={answers}
              explanation={explanation}
              evidence={displayedEvidence}
              clues={displayedClues}
              messages={messages}
              locale={locale}
              onToggle={() => setSourceOpen((open) => !open)}
            />
          )}
        />
      </div>
    </div>
  );
}
