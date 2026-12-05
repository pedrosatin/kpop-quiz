import type { ComponentChildren, Ref } from "preact";
import { useEffect, useId, useRef } from "preact/hooks";
import type { Messages, SeoRouteKey } from "../../i18n/catalog-types";
import { dailyChallengeNumber } from "../../lib/daily-challenge";
import type { Locale } from "../../lib/quiz-types";
import { GameIcon } from "../GameNav/GameIcon";

export interface ResultCardMetric {
  label: string;
  value: string | number;
}

export interface ResultCardProps {
  game: SeoRouteKey;
  locale: Locale;
  messages: Messages;
  referenceDate?: string | null | undefined;
  score: string | number;
  total: number;
  title: string;
  titleId?: string | undefined;
  titleRef?: Ref<HTMLHeadingElement> | undefined;
  titleClass?: string | undefined;
  titleTestId?: string | undefined;
  enter?: boolean;
  marks?: readonly boolean[] | undefined;
  metrics?: readonly ResultCardMetric[] | undefined;
  describedBy?: string | undefined;
  describeScore?: boolean;
  children?: ComponentChildren;
}

export function resultCardDate(referenceDate: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "pt-BR" ? "pt-BR" : "en-US", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${referenceDate}T00:00:00Z`));
}

function MarkIcon({ hit }: { hit: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
      {hit ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M7 7l10 10M17 7L7 17" />}
    </svg>
  );
}

export function ResultCard({
  game,
  locale,
  messages,
  referenceDate,
  score,
  total,
  title,
  titleId,
  titleRef,
  titleClass,
  titleTestId,
  enter = false,
  marks,
  metrics,
  describedBy,
  describeScore = false,
  children,
}: ResultCardProps) {
  const t = messages.resultCard;
  const fallbackTitleId = useId();
  const slot = useRef<HTMLDivElement>(null);
  const scoreId = useId();
  const headingId = titleId ?? fallbackTitleId;
  const number = referenceDate ? dailyChallengeNumber(game, referenceDate) : null;
  const date = referenceDate && /^\d{4}-\d{2}-\d{2}$/.test(referenceDate) ? resultCardDate(referenceDate, locale) : null;
  const shown = metrics?.filter((metric) => metric.value !== "") ?? [];

  useEffect(() => {
    if (!enter) return;
    const element = slot.current;
    if (element && element.getBoundingClientRect().top < 0) element.scrollIntoView?.({ block: "start" });
  }, []);

  return (
    <div class="result-card-slot" ref={slot}>
      <div
        class={`result-card result-card--${game}${enter ? " result-card--enter" : ""}`}
        data-testid="result-card"
        {...(enter ? { "data-reduced-motion": "fade" } : {})}
      >
        <div class="result-card-face">
          <p class="result-card-top">
            <GameIcon game={game} size={18} />
            {number !== null ? <span data-testid="result-card-number">{t.number(number)}</span> : null}
            {date ? <span class="result-card-date">{date}</span> : null}
          </p>
          <p id={scoreId} class="result-card-score" data-testid="result-card-score">
            <span aria-hidden="true">
              {score}
              <span class="result-card-total">/{total}</span>
            </span>
            <span class="visually-hidden">{score === "X" ? t.scoreMiss(total) : t.score(String(score), total)}</span>
          </p>
          <h2
            id={headingId}
            {...(titleRef ? { ref: titleRef } : {})}
            tabIndex={-1}
            class={`result-card-title${titleClass ? ` ${titleClass}` : ""}`}
            aria-describedby={describedBy ? (describeScore ? `${scoreId} ${describedBy}` : describedBy) : scoreId}
            {...(titleTestId ? { "data-testid": titleTestId } : {})}
            {...(enter ? { "data-feedback": "result" } : {})}
          >
            {title}
          </h2>
          {children ? <div class="result-card-detail">{children}</div> : null}
          {marks && marks.length > 0 ? (
            <ol
              class={`result-card-marks${marks.length > 10 ? " result-card-marks--dense" : ""}`}
              style={`--marks:${Math.min(marks.length, 10)}`}
              aria-label={t.marks}
              data-testid="result-card-marks"
            >
              {marks.map((hit, index) => (
                <li key={index} class={hit ? "is-hit" : "is-miss"}>
                  <MarkIcon hit={hit} />
                  <span class="visually-hidden">{hit ? t.hit : t.miss}</span>
                </li>
              ))}
            </ol>
          ) : null}
          {shown.length > 0 ? (
            <dl class="result-card-metrics" data-testid="result-card-metrics">
              {shown.map((metric) => (
                <div key={metric.label}>
                  <dt>{metric.label}</dt>
                  <dd>{metric.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>
      </div>
    </div>
  );
}
