import { cellKey } from "./word-search-state";
import { useFinishVibration } from "../../lib/use-finish-vibration";
import { actionBarFeedback } from "../Feedback/action-bar-feedback";
import { useRef } from "preact/hooks";
import type { WordSearchPuzzle } from "../../lib/word-search-types";
import type { Locale } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import { buildLocalizedDisplayNames } from "../../lib/display-name";
import { useWordSearchGame, wordSearchMatchId } from "./useWordSearchGame";
import { WordSearchHeader } from "./WordSearchHeader";
import { WordSearchGrid } from "./WordSearchGrid";
import { WordSearchList } from "./WordSearchList";
import { WordSearchResult } from "./WordSearchResult";
import { WordSearchBarMessage, actionBarTone } from "./WordSearchBarMessage";
import { WordSearchProgress } from "./word-search-progress";
import { WordSearchShareNote, useShareNote } from "./word-search-share-note";
import { hasGivenUp } from "./word-search-state";
import { archiveRound } from "../../lib/daily-archive";
import { dailyBoardRound, useRecordDailyMatch } from "../../lib/use-record-daily-match";
import { useFocusOnChange } from "../../lib/use-focus-on-change";
import { useGiveUpConfirm } from "../../lib/use-give-up-confirm";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog";
import { DailyDone, useDailyMatchDone } from "../Results/DailyDone";

interface WordSearchGameContentProps {
  puzzle: WordSearchPuzzle;
  locale: Locale;
  daily?: boolean;
  archive?: boolean;
  shareUrl?: string;
  headingLevel?: 2 | 3;
}

export function WordSearchGameContent({
  puzzle,
  locale,
  daily = true,
  archive = false,
  shareUrl,
  headingLevel = 2,
}: WordSearchGameContentProps) {
  const messages = getMessages(locale);
  const t = messages.wordSearch;
  const {
    foundWordIds,
    elapsedSeconds,
    status,
    easyMode,
    setEasyMode,
    focusedCell,
    anchorCell,
    activePath,
    foundCellsMap,
    justAcceptedKeys,
    revealedCells,
    lastCheck,
    handleCellPointerDown,
    handleCellPointerEnter,
    handleCellPointerUp,
    handleKeyDown,
    giveUp,
  } = useWordSearchGame(puzzle, locale, { daily: daily && !archive });

  const totalWords = puzzle.words.length;
  const foundCount = foundWordIds.length;
  const completed = status === "completed";
  const gaveUp = hasGivenUp(status, foundCount, totalWords);

  const finishedOnLoad = useRef(completed);
  const resultTitle = useRef<HTMLHeadingElement>(null);
  useFocusOnChange(resultTitle, completed && !finishedOnLoad.current);
  useFinishVibration(completed && !finishedOnLoad.current);

  const { shareNote, onCopied, onShareFailed } = useShareNote();
  const { confirmGiveUpOpen, requestGiveUp, closeGiveUpConfirm, confirmGiveUp } = useGiveUpConfirm();

  const round = archive
    ? archiveRound("wordSearch", puzzle.reference_date, wordSearchMatchId(puzzle))
    : daily
      ? dailyBoardRound(puzzle, wordSearchMatchId(puzzle))
      : null;
  useRecordDailyMatch("word-search", round, completed, foundCount >= totalWords);
  const dayDone = useDailyMatchDone(
    "word-search",
    puzzle.reference_date,
    wordSearchMatchId(puzzle),
    completed,
  );

  const displayNames = buildLocalizedDisplayNames(puzzle.words, locale);
  const wordName = (id: string) => displayNames.get(id) ?? "";

  const barState = actionBarTone(completed, gaveUp, lastCheck, activePath.length > 1 || anchorCell !== null);

  if (daily && !archive && dayDone) {
    return <DailyDone game="wordSearch" locale={locale} referenceDate={puzzle.reference_date} />;
  }

  return (
    <section class="game-card game-card--wide word-search" id="word-search" data-testid="game-board">
      <div class="word-search-layout">
        <WordSearchHeader puzzle={puzzle} locale={locale} headingLevel={headingLevel} />

        <div class="word-search-board">
          <WordSearchGrid
            board={puzzle}
            gridLabel={t.gridLabel}
            cellAria={t.cellAria}
            focusedCell={focusedCell}
            anchorCell={anchorCell}
            activePath={activePath}
            foundCellsMap={foundCellsMap}
            cellExtraClass={(row, col) => justAcceptedKeys.has(cellKey({ row, col })) ? "is-just-accepted" : undefined}
            revealedCells={revealedCells}
            onCellPointerDown={handleCellPointerDown}
            onCellPointerEnter={handleCellPointerEnter}
            onCellPointerUp={handleCellPointerUp}
            onKeyDown={handleKeyDown}
          />
        </div>

        <WordSearchList
          puzzle={puzzle}
          locale={locale}
          foundWordIds={foundWordIds}
          easyMode={easyMode}
          onToggleEasyMode={() => setEasyMode(!easyMode)}
          completed={completed}
          headingLevel={headingLevel}
        />
      </div>

      <div class={`game-actions word-search-actions${barState}`} data-feedback={actionBarFeedback(barState, completed)}>
        <div
          class={`game-actions-message word-search-message${completed ? " visually-hidden" : ""}`}
          role="status"
          aria-live="polite"
        >
          {completed ? (
            <WordSearchShareNote note={shareNote} messages={messages} />
          ) : (
            <WordSearchBarMessage
              puzzle={puzzle}
              t={t}
              activePath={activePath}
              anchorCell={anchorCell}
              lastCheck={lastCheck}
              foundCount={foundCount}
              wordName={wordName}
            />
          )}
        </div>
        {completed ? (
          <WordSearchResult
            puzzle={puzzle}
            locale={locale}
            elapsedSeconds={elapsedSeconds}
            foundCount={foundCount}
            gaveUp={gaveUp}
            titleRef={resultTitle}
            onCopied={onCopied}
            onShareFailed={onShareFailed}
            enter={!finishedOnLoad.current}
            daily={daily && !archive}
            archive={archive}
            {...(shareUrl !== undefined ? { shareUrl } : {})}
          />
        ) : (
          <>
            <WordSearchProgress t={t} foundCount={foundCount} totalWords={totalWords} elapsedSeconds={elapsedSeconds} />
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
        onConfirm={() => confirmGiveUp(giveUp)}
        onCancel={closeGiveUpConfirm}
      />
    </section>
  );
}
