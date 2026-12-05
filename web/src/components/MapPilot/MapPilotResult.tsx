import type { Ref } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import type { MapPilotCountry, MapPilotEvent } from "../../data/map-pilot";
import { mapPilotCountryLabel } from "../../data/map-pilot";
import type { Locale } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import { seoShareUrl } from "../../lib/seo-routes";
import { withShareUrl } from "../Results/share-text";
import { useGameShareAction } from "../Results/use-game-share-action";
import { useResultActionGuard } from "../Results/use-result-action-guard";
import { DailyNext } from "../Results/DailyNext";
import { SourceLink } from "../Source/SourceCitation";
import { countRightAnswers, isRightAnswer } from "./map-pilot-turn";
import { ResultCard } from "../Results/ResultCard";
export { RESULT_GUARD_MS } from "../Results/use-result-action-guard";

interface ResultCopy {
  complete: string;
  summary: (correct: number, total: number) => string;
  shareLine: (correct: number, total: number) => string;
  reviewTitle: string;
  right: string;
  wrong: string;
  answerWas: string;
  yourAnswer: string;
  scheduleSource: string;
  openSchedule: string;
  locator: string;
  musicBrainzEvent: string;
  openMusicBrainz: string;
  wikidataCheck: (qid: string) => string;
  checkedAt: (date: string) => string;
  scheduleNote: string;
}

const COPY: Record<Locale, ResultCopy> = {
  "pt-BR": {
    complete: "Rodada concluída",
    summary: (correct, total) => `${correct} de ${total} certas.`,
    shareLine: (correct, total) => `${correct}/${total} datas certas`,
    reviewTitle: "Datas da rodada",
    right: "Certa",
    wrong: "Errada",
    answerWas: "País correto",
    yourAnswer: "Sua resposta",
    scheduleSource: "Agenda oficial da YG.",
    openSchedule: "Abrir a agenda",
    locator: "Local na fonte:",
    musicBrainzEvent: "Evento no MusicBrainz.",
    openMusicBrainz: "Abrir o evento",
    wikidataCheck: (qid) => `País do local do show no Wikidata (${qid}).`,
    checkedAt: (date) => `Agenda conferida em ${date}.`,
    scheduleNote: "Estar na agenda oficial não confirma que o show aconteceu.",
  },
  en: {
    complete: "Round complete",
    summary: (correct, total) => `${correct} of ${total} right.`,
    shareLine: (correct, total) => `${correct}/${total} dates right`,
    reviewTitle: "Dates in this round",
    right: "Right",
    wrong: "Wrong",
    answerWas: "Correct country",
    yourAnswer: "Your answer",
    scheduleSource: "YG official schedule.",
    openSchedule: "Open the schedule",
    locator: "Location in source:",
    musicBrainzEvent: "MusicBrainz event.",
    openMusicBrainz: "Open the event",
    wikidataCheck: (qid) => `Country of the show's location on Wikidata (${qid}).`,
    checkedAt: (date) => `Schedule checked on ${date}.`,
    scheduleNote: "Being on the official schedule does not confirm the show took place.",
  },
};

export function formatMapDate(value: string, locale: Locale, month: "long" | "short" = "long"): string {
  return new Intl.DateTimeFormat(locale === "pt-BR" ? "pt-BR" : "en-GB", {
    day: "numeric",
    month,
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

/**
 * The place in the YG schedule as a reader would say it: "GOYANG > GOYANG
 * STADIUM > 2025-07-05" becomes "GOYANG, GOYANG STADIUM". The date is
 * dropped because the review line already shows it.
 */
export function readableScheduleLocator(locator: string, eventDate: string): string {
  const parts = locator.split(">").map((part) => part.trim()).filter(Boolean);
  if (parts.length > 1 && parts[parts.length - 1] === eventDate) parts.pop();
  return parts.join(", ") || locator;
}

export function wikidataRevisionUrl(event: Pick<MapPilotEvent, "country_check_wikidata_id" | "country_check_wikidata_revid">): string {
  return `https://www.wikidata.org/w/index.php?title=${event.country_check_wikidata_id}&oldid=${event.country_check_wikidata_revid}`;
}

export function mapShareText(
  roundDate: string,
  round: readonly MapPilotEvent[],
  answers: readonly string[],
  locale: Locale,
): string {
  const marks = round.map((event, i) => (isRightAnswer(event, answers[i]) ? "🟩" : "⬛")).join("");
  const correct = countRightAnswers(round, answers);
  const messages = getMessages(locale);
  return withShareUrl(
    `${messages.mapShareHeader(roundDate)}\n${COPY[locale].shareLine(correct, round.length)}\n${marks}`,
    seoShareUrl("mapPilot", locale),
  );
}

function answerLabel(
  featureId: string | undefined,
  countryByFeature: ReadonlyMap<string, MapPilotCountry>,
  locale: Locale,
): string {
  const country = featureId ? countryByFeature.get(featureId) : undefined;
  return country ? mapPilotCountryLabel(country, locale) : getMessages(locale).noAnswer;
}

function MapPilotReviewItem({
  event,
  answer,
  countryByFeature,
  locale,
}: {
  event: MapPilotEvent;
  answer: string | undefined;
  countryByFeature: ReadonlyMap<string, MapPilotCountry>;
  locale: Locale;
}) {
  const copy = COPY[locale];
  const messages = getMessages(locale);
  const isRight = isRightAnswer(event, answer);
  return (
    <li class={`review-item ${isRight ? "is-correct" : "is-wrong"}`}>
      <div class="review-item-header">
        <span class={`badge ${isRight ? "badge-success" : "badge-failure"}`}>
          {isRight ? copy.right : copy.wrong}
        </span>
      </div>
      <h4 class="review-item-title">{formatMapDate(event.event_date, locale)}</h4>
      <p>
        <span class="review-label">{copy.answerWas}: </span>
        <strong>{answerLabel(event.map_feature_id, countryByFeature, locale)}</strong>
      </p>
      <p>
        <span class="review-label">{copy.yourAnswer}: </span>
        <strong class={isRight ? "text-success" : "text-error"}>{answerLabel(answer, countryByFeature, locale)}</strong>
      </p>
      <ul class="map-pilot-review-sources">
        <li>
          {copy.scheduleSource}{" "}
          <a href={event.source_url} target="_blank" rel="noreferrer">{copy.openSchedule}</a>
          <span class="map-pilot-source-locator" title={event.source_locator}>
            {copy.locator} {readableScheduleLocator(event.source_locator, event.event_date)}
          </span>
        </li>
        <li>
          {copy.musicBrainzEvent}{" "}
          <a href={event.musicbrainz_event_url} target="_blank" rel="noreferrer">{copy.openMusicBrainz}</a>
        </li>
        <li>
          {copy.wikidataCheck(event.country_check_wikidata_id)}{" "}
          <SourceLink
            url={wikidataRevisionUrl(event)}
            revision={event.country_check_wikidata_revid}
            messages={messages}
          />
        </li>
        <li class="map-pilot-source-locator">{copy.checkedAt(formatMapDate(event.source_checked_at, locale, "short"))}</li>
      </ul>
    </li>
  );
}

export interface MapPilotResultProps {
  roundDate: string;
  round: readonly MapPilotEvent[];
  answers: readonly string[];
  countryByFeature: ReadonlyMap<string, MapPilotCountry>;
  locale: Locale;
  /** When the round ended by give-up, the per-date answers open revealed. */
  gaveUp?: boolean;
  onCopied?: () => void;
  onShareFailed?: () => void;
  titleRef?: Ref<HTMLHeadingElement>;
  enter?: boolean;
}

/**
 * End of the round, shown in the action bar in place of Next. The bar keeps
 * the score and the buttons; every date with its answers and sources opens
 * below them on request, so the map stays in view.
 */
export function MapPilotResult({
  roundDate,
  round,
  answers,
  countryByFeature,
  locale,
  gaveUp = false,
  onCopied,
  onShareFailed,
  titleRef,
  enter = true,
}: MapPilotResultProps) {
  const copy = COPY[locale];
  const messages = getMessages(locale);
  const [sourceOpen, setSourceOpen] = useState(gaveUp);
  const titleId = useId();
  const summaryId = useId();
  const sourceId = useId();
  const shareFailedId = useId();
  const source = useRef<HTMLDivElement>(null);
  const { guarded, ignoreRepeat } = useResultActionGuard();
  const { copied, shareFailed, handleShare } = useGameShareAction({ onCopied, onShareFailed, analytics: { game: "map", locale, daily: "yes" } });

  const openedByDefault = useRef(sourceOpen);
  useEffect(() => {
    if (!sourceOpen) return;
    if (openedByDefault.current) {
      openedByDefault.current = false;
      return;
    }
    source.current?.scrollIntoView?.({ block: "nearest" });
  }, [sourceOpen]);

  const correct = countRightAnswers(round, answers);
  const shareText = mapShareText(roundDate, round, answers, locale);

  return (
    <section class="map-pilot-result" data-testid="game-result" aria-labelledby={titleId}>
      <ResultCard
        game="mapPilot"
        locale={locale}
        messages={messages}
        referenceDate={roundDate}
        score={correct}
        total={round.length}
        title={copy.complete}
        titleId={titleId}
        titleRef={titleRef}
        titleClass="game-actions-title map-pilot-result-title"
        enter={enter}
        describedBy={summaryId}
        marks={round.map((event, i) => isRightAnswer(event, answers[i]))}
      >
        <p id={summaryId} class="map-pilot-result-summary">{copy.summary(correct, round.length)}</p>
      </ResultCard>

      <div class="map-pilot-result-buttons">
        <button type="button" class="btn btn-primary" onKeyDown={ignoreRepeat} onClick={guarded(() => { void handleShare(shareText); })}>
          {copied ? messages.copiedToClipboard : messages.share}
        </button>
        <button
          type="button"
          class="btn btn-secondary"
          aria-expanded={sourceOpen}
          aria-controls={sourceId}
          onKeyDown={ignoreRepeat}
          onClick={guarded(() => setSourceOpen((open) => !open))}
        >
          {sourceOpen ? messages.hideSource : messages.showSource}
        </button>
      </div>

      <DailyNext game="mapPilot" locale={locale} shareText={shareText} referenceDate={roundDate} />

      {shareFailed && (
        <div class="map-pilot-share-fallback">
          <p id={shareFailedId}>{messages.shareFailed}</p>
          <textarea
            class="share-preview"
            readOnly
            rows={3}
            value={shareText}
            aria-label={messages.shareTextLabel}
            aria-describedby={shareFailedId}
            onFocus={(event) => (event.currentTarget as HTMLTextAreaElement).select()}
            onClick={(event) => (event.currentTarget as HTMLTextAreaElement).select()}
          />
        </div>
      )}

      <div ref={source} id={sourceId} class="map-pilot-source source-panel" hidden={!sourceOpen}>
        {sourceOpen && (
          <section class="review-section map-pilot-review" aria-labelledby={`${sourceId}-title`}>
            <h3 id={`${sourceId}-title`} class="review-section-title">{copy.reviewTitle}</h3>
            <p class="map-pilot-review-note">{copy.scheduleNote}</p>
            <ol class="review-list">
              {round.map((event, i) => (
                <MapPilotReviewItem
                  key={event.event_mbid}
                  event={event}
                  answer={answers[i]}
                  countryByFeature={countryByFeature}
                  locale={locale}
                />
              ))}
            </ol>
          </section>
        )}
      </div>
    </section>
  );
}
