import { useEffect, useLayoutEffect, useState } from "preact/hooks";
import { getMessages } from "../../i18n/registry";
import type { Locale } from "../../lib/quiz-types";
import { useRecordDailyMatch } from "../../lib/use-record-daily-match";
import { isDailyMatchRecorded } from "../../lib/player-stats";
import { dailyReferenceDate } from "../../data/daily-artifact";
import { groupEvidence } from "./AnswerFeedback";
import { isQuizWin, quizDailyRound } from "./quiz-match";
import { loadRound } from "./quiz-load";
import { retryRound, restartRound } from "./quiz-replay";
import {
  advanceRound,
  confirmGiveUp,
  expireQuestion,
  revealClue,
  startRound,
  submitAnswer,
} from "./quiz-round-actions";
import { countedDailyDate, QuizScreen, restoredDailyDate } from "./QuizScreen";
import type { QuizPlayContext } from "./types";
import { useQuizAnalytics } from "./useQuizAnalytics";
import { useQuizFocus } from "./useQuizFocus";
import { useQuizMatch } from "./useQuizMatch";
import { useQuizProgressAutosave, useQuizProgressWriter } from "./useQuizProgress";
import { useQuizRoundLoad } from "./useQuizRoundLoad";
import { useQuizSettings } from "./useQuizSettings";
import { useDailyDoneGeneralResume, useGeneralResume } from "./useGeneralResume";
import { useOtherLocaleRound } from "./useOtherLocaleRound";
import { useQuizTimer } from "./useQuizTimer";
import type { QuizDecadeValue, QuizTheme } from "./url-params";

export { groupEvidence };

export type QuizStage = "hub" | "play" | "after";

function completedFeatureDate({ match, settings }: QuizPlayContext, hydrated: boolean): string | undefined {
  const restored = restoredDailyDate(match, settings);
  if (restored !== undefined) return restored;
  if (!hydrated || match.state !== "loading" || settings.theme !== "daily") return undefined;
  const today = dailyReferenceDate();
  return isDailyMatchRecorded("quiz", today) ? today : undefined;
}

function quizStage({ match, settings }: QuizPlayContext, featureDone: boolean): QuizStage {
  if (match.state === "question.ready" || match.state === "question.answered") return "play";
  if (featureDone) return "hub";
  if (match.state === "results" || countedDailyDate(match, settings) !== undefined) return "after";
  return "hub";
}

export function Quiz({ locale, initialAvailableDecades = [], layout, onStageChange }: {
  locale: Locale;
  initialAvailableDecades?: QuizDecadeValue[];
  layout?: "feature";
  onStageChange?: (stage: QuizStage) => void;
}) {
  const messages = getMessages(locale);
  const settings = useQuizSettings(locale, initialAvailableDecades);
  const match = useQuizMatch();
  const generalResume = useGeneralResume(locale, settings);
  const dailyDoneGeneralResume = useDailyDoneGeneralResume(locale, settings);
  const otherLocaleRound = useOtherLocaleRound(locale);
  const [hydrated, setHydrated] = useState(false);
  const [setupView, setSetupView] = useState<"feature" | "full" | "custom">("feature");
  const [resultOpen, setResultOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const leaveFeature = () => setSetupView((view) => (view === "feature" ? "full" : view));
  const analytics = useQuizAnalytics(locale, settings, match);
  const persistProgress = useQuizProgressWriter(locale, settings, match);
  const question = match.session?.questions[match.questionIndex];
  const timerSeconds = settings.timerEnabled ? 20 : match.session?.config.timer_seconds ?? null;
  const play: QuizPlayContext = { locale, settings, match, question, timerSeconds, persistProgress, analytics };

  const { secondsLeft } = useQuizTimer({
    active: match.state === "question.ready" && Boolean(question),
    deadlineMs: match.state === "question.ready" ? match.deadlineMs : null,
    onExpire: () => expireQuestion(play),
  });
  const load = () => loadRound(play);

  useEffect(() => setHydrated(true), []);

  useQuizRoundLoad(settings.requestKey, load, match.loadRequestRef);

  const focus = useQuizFocus(match);
  const { setupHeadingRef } = focus;
  const selectTheme = (theme: QuizTheme) => {
    if (theme === "history" && generalResume) match.focusRestoredRef.current = true;
    settings.selectTheme(theme);
  };
  useRecordDailyMatch(
    "quiz",
    quizDailyRound(match.session, settings.theme),
    match.state === "results",
    match.session !== null && isQuizWin(match.session, match.history),
  );
  useQuizProgressAutosave(match, persistProgress);

  const feature = layout === "feature" && setupView === "feature";
  const featureDoneDate = feature && !resultOpen ? completedFeatureDate(play, hydrated) : undefined;
  const stage = quizStage(play, featureDoneDate !== undefined);
  useLayoutEffect(() => onStageChange?.(stage), [stage, onStageChange]);
  const enter = starting && stage === "play" && match.questionIndex === 0;
  useEffect(() => { if (starting && !enter) setStarting(false); }, [starting, enter]);

  useEffect(() => {
    if (resultOpen) document.getElementById("result-heading")?.focus();
  }, [resultOpen]);

  useEffect(() => {
    if (setupView !== "custom") return;
    const heading = setupHeadingRef.current;
    heading?.focus({ preventScroll: true });
    heading?.closest(".quiz-setup")?.scrollIntoView?.({ block: "start" });
  }, [setupView, setupHeadingRef]);

  return (
    <QuizScreen
      locale={locale}
      messages={messages}
      settings={settings}
      match={match}
      question={question}
      hydrated={hydrated}
      timerVisible={timerSeconds !== null}
      secondsLeft={secondsLeft}
      focus={focus}
      generalResume={generalResume}
      dailyDoneGeneralResume={dailyDoneGeneralResume}
      otherLocaleRound={otherLocaleRound}
      feature={feature}
      featureDone={featureDoneDate}
      customizeOpen={setupView === "custom"}
      enter={enter}
      actions={{
        load: () => retryRound(play),
        retryUnavailable: () => { if (!settings.clearDecadeFilter()) load(); },
        start: () => { setStarting(true); startRound(play); },
        restart: () => restartRound(play),
        submit: () => submitAnswer(play),
        advance: () => advanceRound(play),
        requestGiveUp: match.requestGiveUp,
        confirmGiveUp: () => confirmGiveUp(play),
        revealClue: () => revealClue(play),
        selectTheme,
        playGeneral: () => {
          leaveFeature();
          match.setState("loading");
          match.focusSetupRef.current = true;
          match.focusRestoredRef.current = true;
          selectTheme("history");
        },
        customize: () => setSetupView("custom"),
        showResult: () => setResultOpen(true),
        openSetup: () => {
          leaveFeature();
          match.setState("loading");
          match.focusSetupRef.current = true;
          match.skipResumeRef.current = true;
          selectTheme("history");
        },
      }}
    />
  );
}
