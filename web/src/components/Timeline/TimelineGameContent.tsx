import { useFinishVibration } from "../../lib/use-finish-vibration";
import { useCallback, useRef, useState } from "preact/hooks";
import type { Locale, TimelinePuzzle } from "../../lib/quiz-types";
import { archiveRound } from "../../lib/daily-archive";
import { dailyBoardRound, useRecordDailyMatch } from "../../lib/use-record-daily-match";
import { timelineMatchId, useTimelineGame } from "./useTimelineGame";
import { TimelineBoard } from "./TimelineBoard";
import { TimelineResults } from "./TimelineResults";
import { useFocusOnChange } from "../../lib/use-focus-on-change";
import { useGiveUpConfirm } from "../../lib/use-give-up-confirm";
import { getMessages } from "../../i18n/registry";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog";
import { DailyDone, useDailyMatchDone } from "../Results/DailyDone";

export interface TimelineGameContentProps {
  puzzle: TimelinePuzzle;
  locale: Locale;
  archive?: boolean;
}

export function TimelineGameContent({
  puzzle,
  locale,
  archive = false,
}: TimelineGameContentProps) {
  const {
    orderedEvents,
    orderedEventIds,
    gameStatus,
    gaveUp,
    score,
    results,
    canonicalOrder,
    moveUp,
    moveDown,
    setOrder,
    submit,
    shareText,
  } = useTimelineGame(puzzle, locale, { archive });

  const playedHere = useRef(false);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  useFocusOnChange(resultTitle, gameStatus === "submitted" && playedHere.current);
  useFinishVibration(gameStatus === "submitted" && playedHere.current);

  const isButtonAction = useRef(false);

  const handleMoveUp = useCallback(
    (index: number) => {
      isButtonAction.current = true;
      moveUp(index);
    },
    [moveUp]
  );

  const handleMoveDown = useCallback(
    (index: number) => {
      isButtonAction.current = true;
      moveDown(index);
    },
    [moveDown]
  );

  const handleReorder = useCallback(
    (from: number, to: number) => {
      if (isButtonAction.current) {
        isButtonAction.current = false;
        return;
      }
      const next = [...orderedEventIds];
      const [item] = next.splice(from, 1);
      if (item) {
        next.splice(to, 0, item);
        setOrder(next);
      }
    },
    [orderedEventIds, setOrder]
  );

  const messages = getMessages(locale);

  const handleSubmit = useCallback(() => {
    playedHere.current = true;
    submit();
  }, [submit]);

  const { confirmGiveUpOpen, requestGiveUp, closeGiveUpConfirm, confirmGiveUp } = useGiveUpConfirm();
  const giveUpHere = () => {
    playedHere.current = true;
    submit(true);
  };

  const isWin = !gaveUp && score === puzzle.events.length;
  const [archiveMatch] = useState(() =>
    archive ? archiveRound("timeline", puzzle.reference_date, timelineMatchId(puzzle)) : null,
  );
  const round = archive ? archiveMatch : dailyBoardRound(puzzle, timelineMatchId(puzzle));
  useRecordDailyMatch("timeline", round, gameStatus === "submitted", isWin);
  const dailyDone = useDailyMatchDone("timeline", puzzle.reference_date, timelineMatchId(puzzle), gameStatus === "submitted");
  const dayDone = dailyDone && !archive;

  if (dayDone) {
    return <DailyDone game="timeline" locale={locale} referenceDate={puzzle.reference_date} />;
  }

  return (
    <section id="timeline" tabIndex={-1} class="game-card game-card--wide timeline-game" data-testid="game-board" aria-labelledby="timeline-board-heading">
      {gameStatus === "submitted" ? (
        <TimelineResults
          gaveUp={gaveUp}
          score={score}
          totalEvents={puzzle.events.length}
          results={results}
          canonicalEvents={canonicalOrder}
          events={orderedEvents}
          referenceDate={puzzle.reference_date}
          puzzleId={puzzle.puzzle_id}
          shareText={shareText}
          locale={locale}
          titleRef={resultTitle}
          archive={archive}
          enter={playedHere.current}
        />
      ) : (
        <TimelineBoard
          events={orderedEvents}
          locale={locale}
          gameStatus={gameStatus}
          onMoveUp={handleMoveUp}
          onMoveDown={handleMoveDown}
          onReorder={handleReorder}
          onSubmit={handleSubmit}
          onGiveUp={requestGiveUp}
        />
      )}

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
