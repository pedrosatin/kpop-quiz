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
import { CodeGroupsGuessForm } from "./code-groups-guess-form";
import { CodeGroupsHistory } from "./code-groups-history";

export interface CodeGroupsGameContentProps {
  puzzle: CodeGroupsPuzzle;
  locale: Locale;
  messages: Messages;
  archive?: boolean;
}

export function CodeGroupsGameContent({ puzzle, locale, messages, archive = false }: CodeGroupsGameContentProps) {
  const { selection, history, won, finished, pickGroup, clearSlot, lastPick, submit, feedback } =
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

  const resultRef = useRef<HTMLElement>(null);
  const feedbackRef = useRef<HTMLParagraphElement>(null);
  useFocusOnChange(resultRef, finished && playedHere.current);
  useFinishVibration(finished && playedHere.current);
  useCodeGroupsFeedbackScroll(feedback, finished, playedHere, resultRef, feedbackRef);

  const { ignoreRepeat } = useResultActionGuard();

  const nameByQid = groupNamesByQid(puzzle);
  const label = (id: string) => nameByQid.get(id) ?? id;
  const end = archiveEndActions("code", puzzle.reference_date, locale, archive);
  const shareText = generateShareText(puzzle, history, locale, end.shareUrl);
  const attemptsLeft = puzzle.max_attempts - history.length;

  const feedbackText = feedbackMessage(feedback, history, attemptsLeft, messages);
  const pickStatus = lastPick
    ? (lastPick.kind === "placed" ? messages.codePlaced : messages.codeRemoved)(label(lastPick.qid), lastPick.index + 1)
    : "";

  if (dayDone) return <DailyDone game="code" locale={locale} referenceDate={puzzle.reference_date} />;

  return (
    <section id="code-groups" tabIndex={-1} aria-label={messages.codeTitle} class="game-card game-card--wide code-groups" data-testid="game-board">
      <p class="code-sequence-note">{messages.codeSequenceNote}</p>
      {finished ? (
        <CodeGroupsResult
          puzzle={puzzle}
          locale={locale}
          messages={messages}
          won={won}
          attemptsUsed={history.length}
          nameByQid={nameByQid}
          resultRef={resultRef}
          shareText={shareText}
          archive={archive}
        />
      ) : (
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
      <p ref={feedbackRef} role="status" aria-live="polite" aria-atomic="true" class="code-feedback">
        {feedbackText}
      </p>
      <CodeGroupsHistory history={history} label={label} messages={messages} />
    </section>
  );
}
