import type { RefObject } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import type { PlayMode, QuizQuestion, QuizSession } from "../../lib/quiz-types";
import type {  Messages  } from "../../i18n/catalog-types";
import { ProgressHeader } from "./ProgressHeader";
import { QuestionCard } from "./QuestionCard";
import { LicensedMedia } from "./LicensedMedia";
import { HintTray } from "./HintTray";
import { AnswerFeedback } from "./AnswerFeedback";

export interface QuizRoundProps {
  session?: QuizSession | undefined;
  question: QuizQuestion;
  questionIndex?: number | undefined;
  score?: number | undefined;
  secondsLeft?: number | undefined;
  timerVisible?: boolean | undefined;
  selectedId: string | null;
  onSelectOption: (id: string) => void;
  answered: boolean;
  timedOut?: boolean | undefined;
  revealedClues?: string[] | undefined;
  playMode: PlayMode;
  headingRef?: RefObject<HTMLHeadingElement> | undefined;
  actionRef?: RefObject<HTMLButtonElement> | undefined;
  onSubmit: () => void;
  onAdvance?: () => void | undefined;
  onGiveUp?: (() => void) | undefined;
  onRevealClue: () => void;
  messages: Messages;
  /** Inside a group-page section (already an h2), demote the prompt to h3. */
  headingLevel?: 2 | 3;
  enter?: boolean;
}

export function QuizRound({
  session,
  question,
  questionIndex = 0,
  score = 0,
  secondsLeft = 0,
  timerVisible = false,
  selectedId,
  onSelectOption,
  answered,
  timedOut = false,
  revealedClues = [],
  playMode,
  headingRef,
  actionRef,
  onSubmit,
  onAdvance = () => {},
  onGiveUp,
  onRevealClue,
  messages,
  headingLevel = 2,
  enter = false,
}: QuizRoundProps) {
  const totalQuestions = session?.questions?.length ?? 1;
  const roundRef = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    if (window.matchMedia?.("(max-width: 59.999rem)").matches) {
      roundRef.current?.querySelector(".quiz-question-card")?.scrollTo(0, 0);
      roundRef.current?.scrollIntoView({ block: "start" });
    }
  }, [question.id]);

  const seenClueIds = new Set([...question.clues_shown, ...revealedClues]);
  const seenClues = question.clues_available.filter((clue) => seenClueIds.has(clue.id));

  return (
    <section ref={roundRef} id="quiz" tabIndex={-1} class="game-card game-card--wide quiz-round" data-testid="game-board" aria-labelledby="question-heading"
      {...(enter ? { "data-enter": "", "data-reduced-motion": "fade" } : {})}
    >
      <ProgressHeader
        currentIndex={questionIndex}
        totalQuestions={totalQuestions}
        score={score}
        secondsLeft={secondsLeft}
        timerVisible={timerVisible}
        messages={messages}
      />
      <QuestionCard
        {...(headingRef ? { headingRef } : {})}
        prompt={question.prompt}
        options={question.options}
        selectedOptionId={selectedId}
        onSelectOption={onSelectOption}
        answered={answered}
        correctOptionId={question.answer_option_id}
        legendLabel={messages.chooseAnswer}
        headingLevel={headingLevel}
      >
        <LicensedMedia
          media={question.media}
          isAnswered={answered}
          messages={messages}
        />
        <HintTray
          questionId={question.id}
          playMode={playMode}
          cluesAvailable={question.clues_available}
          cluesShown={question.clues_shown}
          revealedClues={revealedClues}
          hintCost={question.hint_cost}
          answered={answered}
          onRevealClue={onRevealClue}
          messages={messages}
        />
      </QuestionCard>
      <AnswerFeedback
        key={question.id}
        {...(actionRef ? { actionRef } : {})}
        answered={answered}
        canSubmit={selectedId !== null}
        isCorrect={!timedOut && selectedId === question.answer_option_id}
        timedOut={timedOut}
        selectedOption={question.options.find((opt) => opt.id === selectedId) ?? null}
        correctOption={question.options.find((opt) => opt.id === question.answer_option_id) ?? null}
        explanation={question.explanation}
        evidence={question.evidence}
        seenClues={seenClues}
        messages={messages}
        locale={question.language}
        isLastQuestion={questionIndex === totalQuestions - 1}
        onSubmit={onSubmit}
        onAdvance={onAdvance}
        onGiveUp={onGiveUp}
      />
    </section>
  );
}
