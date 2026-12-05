import { useFinishVibration } from "../../lib/use-finish-vibration";
import { useRef, useState } from "preact/hooks";
import type { CodeGroupsPuzzle } from "../../data/code-groups";
import type { Locale } from "../../lib/quiz-types";
import type {  Messages  } from "../../i18n/catalog-types";
import { feedbackMessage, generateShareText, groupNamesByQid } from "./code-groups-text";
import { useResultActionGuard } from "../Results/use-result-action-guard";
import { CodeGroupsResult } from "./code-groups-result";
import { DailyDone, useDailyMatchDone } from "../Results/DailyDone";
import { useFocusOnChange } from "../../lib/use-focus-on-change";
import { codeGroupsMatchId, useCodeGroupsGame } from "./useCodeGroupsGame";
import { archiveRound } from "../../lib/daily-archive";
import { dailyBoardRound, useRecordDailyMatch } from "../../lib/use-record-daily-match";
import { archiveEndActions } from "../Archive/archive-end-actions";
import { useCodeGroupsFeedbackScroll } from "./useCodeGroupsFeedbackScroll";
import { CodeGroupsGuessForm, CodeGroupsSubmitButton } from "./code-groups-guess-form";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog";
import { useGiveUpConfirm } from "../../lib/use-give-up-confirm";
import { CodeGroupsHistory } from "./code-groups-history";

export interface CodeGroupsGameContentProps {
  puzzle: CodeGroupsPuzzle;
  locale: Locale;
  messages: Messages;
  archive?: boolean;
}

export function CodeGroupsGameContent({ puzzle, locale, messages, archive = false }: CodeGroupsGameContentProps) {
  const { selection, history, won, gaveUp, finished, pickGroup, clearSlot, lastPick, submit, giveUp, feedback } =
    useCodeGroupsGame(puzzle, locale, archive);
  const [archiveMatch] = useState(() =>
    archive ? archiveRound("code", puzzle.reference_date, codeGroupsMatchId(puzzle)) : null,
  );
  const round = archive ? archiveMatch : dailyBoardRound(puzzle, codeGroupsMatchId(puzzle));
  useRecordDailyMatch("code", round, finished, won);
  const dailyDone = useDailyMatchDone("code", puzzle.reference_date, codeGroupsMatchId(puzzle), finished);
  const dayDone = dailyDone && !archive;

  const playedHere = useRef(false);
  const submitHere = () => {
    playedHere.current = true;
    submit();
  };

  const { confirmGiveUpOpen, requestGiveUp, closeGiveUpConfirm, confirmGiveUp } = useGiveUpConfirm();
  const giveUpHere = () => {
    playedHere.current = true;
    giveUp();
  };

  const resultTitle = useRef<HTMLHeadingElement>(null);
  const feedbackRef = useRef<HTMLDivElement>(null);
  useFocusOnChange(resultTitle, finished && playedHere.current);
  useFinishVibration(finished && playedHere.current);
  useCodeGroupsFeedbackScroll(feedback, finished, playedHere, feedbackRef);

  const { ignoreRepeat } = useResultActionGuard();

  const nameByQid = groupNamesByQid(puzzle);
  const label = (id: string) => nameByQid.get(id) ?? id;
  const end = archiveEndActions("code", puzzle.reference_date, locale, archive);
  const shareText = generateShareText(puzzle, history, locale, end.shareUrl, gaveUp);
  const attemptsLeft = puzzle.max_attempts - history.length;

  const feedbackText = feedbackMessage(feedback, history, attemptsLeft, messages);
  const feedbackSeen = useRef({ feedback, n: 0 });
  if (feedbackSeen.current.feedback !== feedback) feedbackSeen.current = { feedback, n: feedbackSeen.current.n + 1 };
  const feedbackMotion = !feedback || finished || feedback.kind === "slotsFull" ? undefined : feedback.kind === "attempt" ? "attempt" : "incorrect";
  const pickStatus = lastPick
    ? (lastPick.kind === "placed" ? messages.codePlaced : messages.codeRemoved)(label(lastPick.qid), lastPick.index + 1)
    : "";

  if (dayDone) return <DailyDone game="code" locale={locale} referenceDate={puzzle.reference_date} />;

  return (
    <section id="code-groups" tabIndex={-1} aria-label={messages.codeTitle} class="game-card game-card--wide code-groups" data-testid="game-board">
      {!finished && (
        <p class="code-hud" data-testid="code-remaining">
          {messages.codeAttemptsLeft(attemptsLeft)}: {attemptsLeft}/{puzzle.max_attempts}
        </p>
      )}
      <CodeGroupsGuessForm
        symbols={puzzle.symbols}
        nameByQid={nameByQid}
        selection={selection}
        finished={finished}
        messages={messages}
        pickStatus={pickStatus}
        onPick={pickGroup}
        onClearSlot={clearSlot}
        onSubmit={submitHere}
        onRepeatKey={ignoreRepeat}
      />
      {history.length > 0 && <CodeGroupsHistory history={history} label={label} messages={messages} />}
      <div class="game-actions code-actions">
        <div
          ref={feedbackRef}
          class={`game-actions-message code-feedback${finished ? " visually-hidden" : ""}`}
          role="status"
          aria-live="polite"
          aria-atomic="true"
          data-feedback={feedbackMotion}
        >
          {feedbackText && (
            <p key={feedbackSeen.current.n} {...(feedbackMotion === "attempt" ? { "data-reduced-motion": "fade" } : {})}>
              {feedbackText}
            </p>
          )}
        </div>
        {finished ? (
          <CodeGroupsResult
            puzzle={puzzle}
            locale={locale}
            messages={messages}
            won={won}
            gaveUp={gaveUp}
            attemptsUsed={history.length}
            nameByQid={nameByQid}
            titleRef={resultTitle}
            shareText={shareText}
            archive={archive}
            enter={playedHere.current}
          />
        ) : (
          <>
            <CodeGroupsSubmitButton selection={selection} messages={messages} onRepeatKey={ignoreRepeat} />
            <button type="button" class="btn btn-tertiary" onClick={requestGiveUp}>
              {messages.giveUp}
            </button>
          </>
        )}
      </div>

      <ConfirmDialog
        isOpen={confirmGiveUpOpen}
        title={messages.giveUpConfirmTitle}
        body={messages.giveUpConfirmBody}
        confirmLabel={messages.giveUpConfirmAction}
        cancelLabel={messages.cancel}
        onConfirm={() => confirmGiveUp(giveUpHere)}
        onCancel={closeGiveUpConfirm}
      />
    </section>
  );
}
