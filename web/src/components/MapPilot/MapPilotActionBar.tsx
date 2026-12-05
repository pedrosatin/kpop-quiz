import { actionBarFeedback } from "../Feedback/action-bar-feedback";
import type { ComponentChildren, Ref } from "preact";
import { useRef, useState } from "preact/hooks";
import type { MapPilotCountry, MapPilotEvent } from "../../data/map-pilot";
import type { Messages } from "../../i18n/catalog-types";
import type { Locale } from "../../lib/quiz-types";
import type { MapPilotCopy } from "./map-pilot-copy";
import { MapPilotFeedbackMessage, mapPilotBarState, type ShareNotice } from "./map-pilot-feedback";
import { MapPilotNextButton, MapPilotPickForm } from "./MapPilotControls";
import { MapPilotResult } from "./MapPilotResult";
import { classes } from "./map-pilot-targets";
import type { MapTurn, RoundState } from "./map-pilot-turn";
import type { MapRoundActions } from "./useMapRoundActions";

export interface MapPilotActionBarProps {
  locale: Locale;
  copy: MapPilotCopy;
  messages: Messages;
  game: RoundState;
  round: MapPilotEvent[];
  turn: MapTurn;
  countryByFeature: Map<string, MapPilotCountry>;
  sortedCountries: MapPilotCountry[];
  listChoice: string;
  setListChoice: (featureId: string) => void;
  actions: MapRoundActions;
  nextButton: Ref<HTMLButtonElement>;
  resultTitle: Ref<HTMLHeadingElement>;
}

/** The answer controls, the verdict and Next, then the result at the end. */
export function MapPilotActionBar({
  locale,
  copy,
  messages,
  game,
  round,
  turn,
  countryByFeature,
  sortedCountries,
  listChoice,
  setListChoice,
  actions,
  nextButton,
  resultTitle,
}: MapPilotActionBarProps) {
  const [notice, setNotice] = useState<ShareNotice | null>(null);
  const notices = useRef(0);
  const { isComplete, answerState, questionIndex } = turn;

  const barState = mapPilotBarState(answerState);
  let controls: ComponentChildren;
  if (isComplete) {
    controls = (
      <MapPilotResult
        roundDate={game.date}
        round={round}
        answers={game.answers}
        countryByFeature={countryByFeature}
        locale={locale}
        gaveUp={game.gaveUp === true || game.answers.length < round.length}
        onCopied={() => setNotice({ kind: "copied", n: ++notices.current })}
        onShareFailed={() => setNotice({ kind: "shareFailed", n: ++notices.current })}
        titleRef={resultTitle}
        enter={actions.playedHere.current}
      />
    );
  } else if (answerState) {
    controls = (
      <MapPilotNextButton
        buttonRef={nextButton}
        label={questionIndex + 1 === round.length ? copy.finish : copy.next}
        onNext={actions.nextQuestion}
      />
    );
  } else {
    controls = (
      <>
        <MapPilotPickForm
          listChoice={listChoice}
          sortedCountries={sortedCountries}
          locale={locale}
          copy={copy}
          onListChoice={setListChoice}
          onClearPickPrompt={actions.clearPickPrompt}
          onChooseCountry={actions.submitAnswer}
          onEmptySubmit={actions.promptPick}
        />
        <button type="button" class="btn btn-tertiary" onClick={actions.requestGiveUp}>
          {messages.giveUp}
        </button>
      </>
    );
  }

  return (
    <div class={`game-actions map-pilot-actions${barState}`} data-feedback={actionBarFeedback(barState, isComplete)}>
      <div
        class={classes("game-actions-message", isComplete && "visually-hidden")}
        role="status"
        aria-live="polite"
      >
        <MapPilotFeedbackMessage
          key={questionIndex}
          isComplete={isComplete}
          answerState={answerState}
          current={turn.current}
          answerCountry={turn.answerCountry}
          selectedCountry={turn.selectedCountry}
          pickPrompt={actions.pickPrompt}
          notice={notice}
          locale={locale}
          copy={copy}
          messages={messages}
        />
      </div>
      {controls}
    </div>
  );
}
