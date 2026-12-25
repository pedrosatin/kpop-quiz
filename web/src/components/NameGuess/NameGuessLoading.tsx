import type { Locale } from "../../lib/quiz-types";
import { formatCalendarDate } from "../../lib/format-date";
import { NameGuessBoard } from "./NameGuessBoard";
import { VirtualKeyboard } from "./VirtualKeyboard";
import type { NameGuessReserve, NameGuessTranslations } from "./types";
import { SkeletonRegion } from "../Skeleton/Skeleton";

const noop = () => {};

export function NameGuessLoading({ reserve, locale, t, giveUpLabel }: {
  reserve?: NameGuessReserve | undefined;
  locale: Locale;
  t: NameGuessTranslations;
  giveUpLabel: string;
}) {
  const maxAttempts = reserve?.maxAttempts ?? 6;
  return (
    <section id="name-guess" tabIndex={-1} aria-live="polite" aria-busy="true" class="game-card game-card--wide name-guess name-guess-loading">
      <SkeletonRegion label={t.loading} class="name-guess-skeleton">
        <div class="game-layout" aria-hidden="true" inert>
          <div class="name-guess-play">
            <NameGuessBoard
              wordLength={reserve?.wordLength ?? 5}
              maxAttempts={maxAttempts}
              guesses={[]}
              feedbacks={[]}
              currentInput=""
              revealed={0}
              onRevealed={noop}
              t={t}
            />
          </div>
          <div class="game-layout-side">
            <div class="game-actions name-guess-actions">
              <div class="game-hud name-guess-hud">
                <p class="hud-item hud-label">
                  {t.subtitle}
                  {reserve && <> · <span class="name-guess-date">{formatCalendarDate(reserve.referenceDate, locale)}</span></>}
                </p>
                <p class="hud-item hud-value">
                  {t.attemptsLeft}: {maxAttempts}/{maxAttempts}
                </p>
              </div>
              <VirtualKeyboard keyStatuses={{}} onChar={noop} onEnter={noop} onBackspace={noop} t={t} />
            </div>
            <div class="name-guess-options">
              {reserve?.hasHints && <button type="button" class="btn btn-secondary btn-sm" tabIndex={-1}>{t.requestHint}</button>}
              <button type="button" class="btn btn-tertiary" tabIndex={-1}>{giveUpLabel}</button>
              <button type="button" class="btn btn-tertiary btn-sm name-guess-contrast" tabIndex={-1} aria-pressed="false">{t.highContrast}</button>
            </div>
          </div>
        </div>
      </SkeletonRegion>
    </section>
  );
}
