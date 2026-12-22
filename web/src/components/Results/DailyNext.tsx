import { vibrateOnSuccess } from "../../lib/motion";
import { useId, useLayoutEffect, useRef, useState } from "preact/hooks";
import type {  SeoRouteKey  } from "../../i18n/catalog-types";
import { getMessages } from "../../i18n/registry";
import { dailyReferenceDate, secondsUntilNextDaily } from "../../data/daily-artifact";
import { loadDailySetRequirement } from "../../data/daily-set-loader";
import {
  buildDailySetShareText,
  publishedDailyGames,
  recordDailySetComplete,
  rememberDailySetLine,
} from "../../lib/daily-set";
import { completedDailyGames, DAILY_DONE_EVENT, dailyGamePath, formatCountdown, nextDailyGame, statsGameId } from "../../lib/daily-progress";
import { trackDailySetComplete } from "../../lib/game-analytics";
import { activeOverallStreak } from "../../lib/active-streak";
import { loadPlayerStats } from "../../lib/player-stats";
import type { Locale } from "../../lib/quiz-types";
import { seoGameName } from "../../lib/seo-routes";
import { useGameShareAction } from "./use-game-share-action";

interface Plan {
  streak: number;
  next: SeoRouteKey | null;
  deadline: number;
  setComplete: boolean;
  setsCompleted: number;
  setShareText: string | null;
  setJustRecorded: boolean;
  done: number;
  total: number;
}

/**
 * End of a daily game: time left until the next challenge and a link to
 * the next game not finished today. When the last published daily game closes
 * the day, celebrates the set (no intermediate X/N counter) and offers the day
 * share. It reads the clock and storage after mounting; `daily-set.json` starts
 * as "require all" (fail-safe) and refreshes when the loader reports omissions.
 */
export function DailyNext({
  game,
  locale,
  shareText,
  referenceDate,
}: {
  game: SeoRouteKey;
  locale: Locale;
  shareText?: string;
  referenceDate?: string | undefined;
}) {
  const messages = getMessages(locale);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [now, setNow] = useState(0);
  const shareTextId = useId();
  const shareFailedId = useId();
  const celebratedDate = useRef<string | null>(null);
  const { copied, shareFailed, handleShare } = useGameShareAction({
    analytics: {
      game: "daily_set",
      locale,
      daily: "yes",
      contentType: "daily_set",
      itemId: "daily_set",
    },
  });

  useLayoutEffect(() => {
    const start = new Date();
    const today = referenceDate ?? dailyReferenceDate(start);
    if (shareText) {
      rememberDailySetLine(today, statsGameId(game), shareText);
    }

    const apply = (omitted: ReadonlySet<SeoRouteKey>) => {
      const done = completedDailyGames(today, omitted);
      done.add(game);
      for (const key of omitted) done.add(key);
      const published = publishedDailyGames(omitted);
      const setComplete = published.every((key) => done.has(key));
      let setJustRecorded = false;
      if (setComplete) {
        if (recordDailySetComplete(today, true, omitted)) {
          celebratedDate.current = today;
          trackDailySetComplete(locale);
          vibrateOnSuccess();
        }
        setJustRecorded = celebratedDate.current === today;
      }
      const stats = loadPlayerStats();
      setPlan({
        streak: activeOverallStreak(stats.overall, today),
        next: nextDailyGame(game, done),
        deadline: start.getTime() + secondsUntilNextDaily(start) * 1000,
        setComplete,
        setsCompleted: stats.dailySetsCompleted,
        setShareText: setComplete ? buildDailySetShareText(today, locale, true, omitted) : null,
        setJustRecorded,
        done: published.filter((key) => done.has(key)).length,
        total: published.length,
      });
      setNow(start.getTime());
    };

    apply(new Set());
    window.dispatchEvent(new CustomEvent(DAILY_DONE_EVENT, { detail: game }));

    let cancelled = false;
    void loadDailySetRequirement(undefined, today).then(({ omitted }) => {
      if (cancelled || omitted.size === 0) return;
      apply(omitted);
    });

    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [game, locale, shareText, referenceDate]);

  if (!plan) return <div class="daily-next" data-testid="daily-next" />;

  const secondsLeft = Math.ceil((plan.deadline - now) / 1000);
  const base = import.meta.env.BASE_URL.replace(/\/$/, "");
  const { setShareText } = plan;
  const shareBlock = setShareText ? (
    <div class="daily-set-share">
      <button
        type="button"
        class="btn btn-primary"
        onClick={() => { void handleShare(setShareText); }}
      >
        {copied ? <span class="share-label" data-copied="" data-reduced-motion="fade">{messages.copiedToClipboard}</span> : messages.dailySetShare}
      </button>
      {shareFailed ? (
        <div class="daily-set-share-fallback">
          <p id={shareFailedId}>{messages.shareFailed}</p>
          <textarea
            id={shareTextId}
            class="share-preview"
            readOnly
            rows={6}
            value={setShareText}
            aria-label={messages.shareTextLabel}
            aria-describedby={shareFailedId}
            onFocus={(event) => (event.currentTarget).select()}
            onClick={(event) => (event.currentTarget).select()}
          />
        </div>
      ) : null}
    </div>
  ) : null;

  return (
    <div class="daily-next" data-testid="daily-next">
      {plan.next ? (
        <a class="btn btn-secondary daily-next-link" href={`${base}${dailyGamePath(plan.next, locale)}`}>
          {messages.dailyNextGame(seoGameName(plan.next, messages))}
          <span aria-hidden="true"> →</span>
        </a>
      ) : plan.setJustRecorded ? (
        <div class="daily-set-complete daily-set-complete--enter" data-testid="daily-set-complete">
          <h3 class="result-title daily-set-title" data-feedback="result">
            {messages.dailySetCompleteTitle}
          </h3>
          <div class="daily-set-body">
            <p class="daily-next-done">{messages.dailyAllDone}</p>
            <p class="daily-set-count">{messages.dailySetCompleteBody(plan.setsCompleted)}</p>
          </div>
          {shareBlock}
        </div>
      ) : (
        <div class="daily-set-complete" data-testid="daily-set-complete">
          <p class="daily-next-done">{messages.dailyAllDone}</p>
          {shareBlock}
        </div>
      )}
      <DailyMeta plan={plan} secondsLeft={secondsLeft} locale={locale} />
    </div>
  );
}

function DailyMeta({ plan, secondsLeft, locale }: { plan: Plan; secondsLeft: number; locale: Locale }) {
  const messages = getMessages(locale);
  return (
    <div class="daily-next-meta">
      {plan.streak > 0 && <p class="daily-next-progress">{messages.activeStreak(plan.streak)}</p>}
      {secondsLeft > 0 ? (
        <p class="daily-next-countdown" aria-live="off">{messages.dailyNextIn(formatCountdown(secondsLeft))}</p>
      ) : (
        <p class="daily-next-countdown">
          {messages.dailyNextReady}{" "}
          <button type="button" class="btn btn-secondary" onClick={() => window.location.reload()}>
            {messages.dailyNextReload}
          </button>
        </p>
      )}
      {plan.next ? (
        <p class="daily-next-progress" data-testid="daily-next-progress">{messages.resultCard.dayProgress(plan.done, plan.total)}</p>
      ) : null}
    </div>
  );
}
