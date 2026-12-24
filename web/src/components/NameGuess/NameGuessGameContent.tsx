import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { NameGuessPuzzle, Locale } from "../../lib/quiz-types";
import { NameGuessBoard } from "./NameGuessBoard";
import { NameGuessHints } from "./NameGuessHints";
import { NameGuessResults } from "./NameGuessResults";
import { VirtualKeyboard } from "./VirtualKeyboard";
import type { NameGuessTranslations } from "./types";
import { nameGuessMatchId, useNameGuessGame, type ErrorCode } from "./useNameGuessGame";
import { archiveRound } from "../../lib/daily-archive";
import { dailyBoardRound, useRecordDailyMatch } from "../../lib/use-record-daily-match";
import { useFocusOnChange } from "../../lib/use-focus-on-change";
import { useGiveUpConfirm } from "../../lib/use-give-up-confirm";
import { getMessages } from "../../i18n/registry";
import { formatCalendarDate } from "../../lib/format-date";
import { ConfirmDialog } from "../ConfirmDialog/ConfirmDialog";
import { DailyDone, useDailyMatchDone } from "../Results/DailyDone";
import { typeGuessKey } from "./key-letter";
import { vibrateOnSuccess } from "../../lib/motion";

function isTextEntry(el: HTMLElement): boolean {
  return (
    el.tagName === "INPUT" ||
    el.tagName === "SELECT" ||
    el.tagName === "TEXTAREA" ||
    el.isContentEditable
  );
}

function isActivatable(el: HTMLElement): boolean {
  return el.closest("button, a[href], summary, [role='button'], [role='link']") !== null;
}

function usePhysicalKeyboard(
  enabled: boolean,
  submit: () => void,
  removeLetter: () => void,
  input: { addLetter: (letter: string) => void; status: string; currentInput: string; puzzle: NameGuessPuzzle },
): void {
  const { addLetter, status, currentInput, puzzle } = input;
  const canType = status === "playing" && currentInput.length < puzzle.word_length;
  useLayoutEffect(() => {
    if (!enabled) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target && isTextEntry(target)) return;
      if (e.key === "Enter") {
        if (target && isActivatable(target)) return;
        submit();
      } else if (e.key === "Backspace") {
        removeLetter();
      } else {
        typeGuessKey(e.key, target, addLetter, canType);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [enabled, submit, removeLetter, addLetter, canType]);
}

function errorText(code: ErrorCode, t: NameGuessTranslations, wordLength: number): string {
  if (code === "tooManyLetters") return t.tooManyLetters(wordLength);
  return t[code];
}

export interface NameGuessGameContentProps {
  puzzle: NameGuessPuzzle;
  locale: Locale;
  t: NameGuessTranslations;
  giveUpLabel: string;
  archive?: boolean;
}

export function NameGuessGameContent({ puzzle, locale, t, giveUpLabel, archive = false }: NameGuessGameContentProps) {
  const messages = getMessages(locale);
  const {
    guesses,
    feedbacks,
    currentInput,
    status,
    errorMessage,
    highContrast,
    hintsUsed,
    revealHint,
    revealed,
    revealing,
    keyStatuses,
    addLetter,
    removeLetter,
    submitGuess,
    giveUp,
    toggleHighContrast,
    finishReveal,
  } = useNameGuessGame(puzzle, locale, archive);

  const playedHere = useRef(false);
  const submit = useCallback(() => {
    playedHere.current = true;
    submitGuess();
  }, [submitGuess]);

  const dailyDone = useDailyMatchDone("name-guess", puzzle.reference_date, nameGuessMatchId(puzzle), status !== "playing");
  const dayDone = dailyDone && !archive;

  const [hintConfirmOpen, setHintConfirmOpen] = useState(false);
  const closeHintConfirm = useCallback(() => setHintConfirmOpen(false), []);
  const hints = puzzle.target.clues?.hints ?? [];
  const didRevealHint = useRef(false);
  const lastHint = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (didRevealHint.current) lastHint.current?.focus();
  }, [hintsUsed]);
  usePhysicalKeyboard(!dayDone && !hintConfirmOpen, submit, removeLetter, { addLetter, status, currentInput, puzzle });

  const confirmHint = () => {
    closeHintConfirm();
    didRevealHint.current = true;
    revealHint();
  };

  const attemptsUsed = guesses.length;
  const attemptsRemaining = puzzle.max_attempts - attemptsUsed;
  const isGameOver = status === "won" || status === "lost";
  const showResult = isGameOver && !revealing;
  const endedHere = showResult && playedHere.current;

  const resultTitle = useRef<HTMLHeadingElement>(null);
  useFocusOnChange(resultTitle, endedHere);
  useEffect(() => {
    if (endedHere) vibrateOnSuccess();
  }, [endedHere]);

  const [shareFeedback, setShareFeedback] = useState<{ kind: "copied" | "shareFailed"; n: number } | null>(null);
  const shares = useRef(0);

  const [archiveMatch] = useState(() =>
    archive ? archiveRound("nameGuess", puzzle.reference_date, nameGuessMatchId(puzzle)) : null,
  );
  const round = archive ? archiveMatch : dailyBoardRound(puzzle, nameGuessMatchId(puzzle));
  useRecordDailyMatch("name-guess", round, isGameOver, status === "won", guesses.length);

  const errorDisplay = errorMessage ? errorText(errorMessage, t, puzzle.word_length) : null;

  const { confirmGiveUpOpen, requestGiveUp, closeGiveUpConfirm, confirmGiveUp } = useGiveUpConfirm();
  const giveUpHere = () => {
    playedHere.current = true;
    giveUp();
  };

  let shareMessage = null;
  if (isGameOver && shareFeedback) {
    shareMessage = (
      <p key={shareFeedback.n}>{shareFeedback.kind === "copied" ? t.copied : t.shareFailed}</p>
    );
  }

  const actionsState = !showResult ? "" : status === "won" ? " is-correct" : " is-incorrect";

  if (dayDone) return <DailyDone game="nameGuess" locale={locale} referenceDate={puzzle.reference_date} />;

  return (
    <section
      id="name-guess"
      aria-label={t.title}
      class="game-card game-card--wide name-guess"
      data-testid="game-board"
      data-contrast={highContrast ? "high" : "normal"}
    >
      <div class="game-layout">
        <div class="name-guess-play">
          {errorDisplay && (
            <p class="alert-error name-guess-toast" aria-hidden="true">
              {errorDisplay}
            </p>
          )}
          <NameGuessBoard
            wordLength={puzzle.word_length}
            maxAttempts={puzzle.max_attempts}
            guesses={guesses}
            feedbacks={feedbacks}
            currentInput={currentInput}
            revealed={revealed}
            onRevealed={finishReveal}
            t={t}
          />
        </div>

        <div class="game-layout-side">
          <div class={`game-actions name-guess-actions${actionsState}`}>
            <div class="game-hud name-guess-hud">
              <p class="hud-item hud-label">
                {t.subtitle} · <span class="name-guess-date">{formatCalendarDate(puzzle.reference_date, locale)}</span>
              </p>
              <p role="status" aria-live="polite" class="hud-item hud-value">
                {t.attemptsLeft}: {attemptsRemaining}/{puzzle.max_attempts}
              </p>
            </div>
            <div class="game-actions-message visually-hidden" role="status" aria-live="polite">
              {errorDisplay && <p>{errorDisplay}</p>}
              {shareMessage}
            </div>
            {showResult ? (
              <NameGuessResults archive={archive}
                puzzle={puzzle}
                guesses={guesses}
                feedbacks={feedbacks}
                status={status}
                locale={locale}
                highContrast={highContrast}
                hintsUsed={hintsUsed}
                t={t}
                onCopied={() => setShareFeedback({ kind: "copied", n: ++shares.current })}
                onShareFailed={() => setShareFeedback({ kind: "shareFailed", n: ++shares.current })}
                titleRef={resultTitle}
                endedHere={endedHere}
              />
            ) : (
              <VirtualKeyboard
                keyStatuses={keyStatuses}
                onChar={addLetter}
                onEnter={submit}
                onBackspace={removeLetter}
                t={t}
              />
            )}
          </div>

          <div class="name-guess-options">
            {!isGameOver && hintsUsed < hints.length && (
              <button
                type="button"
                onClick={() => setHintConfirmOpen(true)}
                class="btn btn-secondary btn-sm"
              >
                {t.requestHint}
              </button>
            )}
            {!isGameOver && (
              <button
                type="button"
                onClick={requestGiveUp}
                class="btn btn-tertiary"
              >
                {giveUpLabel}
              </button>
            )}
            <button
              type="button"
              onClick={toggleHighContrast}
              aria-pressed={highContrast}
              class="btn btn-tertiary btn-sm name-guess-contrast"
            >
              {t.highContrast}
            </button>
            {!isGameOver && hintsUsed > 0 && (
              <NameGuessHints hints={hints.slice(0, hintsUsed)} locale={locale} lastHintRef={lastHint} />
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={hintConfirmOpen && !isGameOver}
        title={t.requestHint}
        body={t.hintWarning}
        confirmLabel={t.revealHint}
        cancelLabel={messages.cancel}
        onConfirm={confirmHint}
        onCancel={closeHintConfirm}
      />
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
