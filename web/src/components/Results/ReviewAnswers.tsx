import { SourceDisclosureLabel } from "../Source/SourceDisclosureLabel";
import { useId, useState } from "preact/hooks";
import type {  Messages  } from "../../i18n/catalog-types";
import type { Locale } from "../../lib/quiz-types";
import type { QuestionResult } from "../Quiz/types";
import { groupEvidence } from "../Quiz/AnswerFeedback";
import { LicensedMedia } from "../Quiz/LicensedMedia";
import { SourceCitation } from "../Source/SourceCitation";
import { END_ACTION_LINK } from "./EndActions";
import { reportIssueUrl, type AnswerReport } from "./report-answer";

export interface ReviewAnswersProps {
  items: QuestionResult[];
  messages: Messages;
  locale?: Locale;
  report?: Omit<AnswerReport, "sources"> | undefined;
}

type ReviewFilter = "wrong" | "all";

function ReviewMark({ hit, label }: { hit: boolean; label: string }) {
  return (
    <span class={`quiz-review-mark ${hit ? "is-hit" : "is-miss"}`}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
        {hit ? <path d="M5 12.5l4.5 4.5L19 7.5" /> : <path d="M7 7l10 10M17 7L7 17" />}
      </svg>
      <span class="visually-hidden">{label}</span>
    </span>
  );
}

export function ReviewAnswers({ items, messages, locale = "pt-BR", report }: ReviewAnswersProps) {
  const wrongCount = items.filter((item) => !item.isCorrect).length;
  const offersFilter = wrongCount > 0 && wrongCount < items.length;
  const [filter, setFilter] = useState<ReviewFilter>("wrong");
  const noteId = useId();
  if (items.length === 0) return null;

  const shown = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => !offersFilter || filter === "all" || !item.isCorrect);

  return (
    <section class="review-section quiz-review result-review" aria-labelledby="review-answers-heading">
      <div class="quiz-review-head">
        <h3 id="review-answers-heading" class="review-section-title">
          {messages.reviewTitle}
        </h3>
        {offersFilter ? (
          <div class="quiz-review-filter" role="group" aria-label={messages.reviewFilterLabel} data-testid="review-filter">
            <button type="button" class="btn" aria-pressed={filter === "wrong"} onClick={() => setFilter("wrong")}>
              {messages.reviewFilterWrong}
            </button>
            <button type="button" class="btn" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>
              {messages.reviewFilterAll}
            </button>
          </div>
        ) : null}
      </div>
      {report ? <p id={noteId} class="quiz-review-note">{messages.reportAnswer.notice}</p> : null}
      <ol class="quiz-review-list" data-testid="review-list">
        {shown.map(({ item, index }) => {
          const selectedOption = item.selectedOptionId
            ? item.question.options.find((option) => option.id === item.selectedOptionId)
            : null;
          const correctOption = item.question.options.find(
            (option) => option.id === item.question.answer_option_id
          );
          const displayedEvidence = groupEvidence(item.question.evidence);
          const reportHref = report
            ? reportIssueUrl(
              { ...report, sources: item.question.evidence.map((evidence) => evidence.source_url) },
              locale,
              messages,
            )
            : null;

          return (
            <li key={item.question.id} class={`quiz-review-item ${item.isCorrect ? "is-correct" : "is-wrong"}`}>
              <ReviewMark hit={item.isCorrect} label={item.isCorrect ? messages.correct : messages.incorrect} />
              <div class="quiz-review-body">
                <h4 class="quiz-review-title">
                  {index + 1}. {item.question.prompt}
                </h4>
                <p class="quiz-review-answers">
                  <span>
                    <span class="review-label">{messages.yourAnswer}: </span>
                    <strong>{selectedOption ? selectedOption.label : messages.noAnswer}</strong>
                  </span>
                  {item.isCorrect ? null : (
                    <>
                      <span aria-hidden="true"> · </span>
                      <span>
                        <span class="review-label">{messages.correctAnswer}: </span>
                        <strong>{correctOption ? correctOption.label : ""}</strong>
                      </span>
                    </>
                  )}
                </p>
                <div class="quiz-review-links">
                  <details class="evidence-details quiz-review-source">
                    <summary><SourceDisclosureLabel messages={messages} /></summary>
                    <p class="review-explanation">{item.question.explanation}</p>
                    {item.question.media && (
                      <LicensedMedia media={item.question.media} isAnswered={true} messages={messages} />
                    )}
                    {displayedEvidence.map((ev) => (
                      <p key={`${ev.source_url}-${ev.revision_id}-${ev.locator}`}>
                        <SourceCitation
                          url={ev.source_url}
                          entity={correctOption?.label ?? item.question.prompt}
                          revision={ev.revision_id}
                          revisionTimestamp={ev.revision_timestamp}
                          locator={ev.locator}
                          fallbackSite={messages.source.project(ev.project)}
                          messages={messages}
                          locale={item.question.language}
                        >
                          {ev.declaredReference && (
                            <> {messages.declaredReference}: {ev.declaredReference}.</>
                          )}
                        </SourceCitation>
                      </p>
                    ))}
                  </details>
                  {reportHref ? (
                    <a
                      class={`${END_ACTION_LINK} quiz-review-report`}
                      href={reportHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-describedby={noteId}
                      data-testid="review-report"
                    >
                      {messages.reportAnswer.link}
                    </a>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
