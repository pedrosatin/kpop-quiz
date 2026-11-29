import type {  Messages  } from "../../i18n/catalog-types";
import type { QuestionResult } from "../Quiz/types";
import { groupEvidence } from "../Quiz/AnswerFeedback";
import { LicensedMedia } from "../Quiz/LicensedMedia";
import { SourceCitation } from "../Source/SourceCitation";

export interface ReviewAnswersProps {
  items: QuestionResult[];
  messages: Messages;
}

export function ReviewAnswers({ items, messages }: ReviewAnswersProps) {
  if (items.length === 0) return null;

  return (
    <section class="review-section" aria-labelledby="review-answers-heading">
      <h3 id="review-answers-heading" class="review-section-title">
        {messages.reviewTitle}
      </h3>
      <ol class="review-list">
        {items.map((item, index) => {
          const selectedOption = item.selectedOptionId
            ? item.question.options.find((option) => option.id === item.selectedOptionId)
            : null;
          const correctOption = item.question.options.find(
            (option) => option.id === item.question.answer_option_id
          );
          const displayedEvidence = groupEvidence(item.question.evidence);

          return (
            <li key={item.question.id} class={`review-item ${item.isCorrect ? "is-correct" : "is-wrong"}`}>
              <div class="review-item-header">
                <span class={`badge ${item.isCorrect ? "badge-success" : "badge-failure"}`}>
                  {item.isCorrect ? messages.correct : messages.incorrect}
                </span>
                <span class="review-item-counter text-muted">
                  {messages.questionCounter(index + 1, items.length)}
                </span>
              </div>
              <h4 class="review-item-title">{item.question.prompt}</h4>
              {item.question.media && (
                <LicensedMedia
                  media={item.question.media}
                  isAnswered={true}
                  messages={messages}
                />
              )}
              <div>
                <p>
                  <span class="review-label">{messages.yourAnswer}: </span>
                  <strong>
                    {selectedOption ? selectedOption.label : messages.noAnswer}
                  </strong>
                </p>
                <p>
                  <span class="review-label">{messages.correctAnswer}: </span>
                  <strong>
                    {correctOption ? correctOption.label : ""}
                  </strong>
                </p>
              </div>
              <p class="review-explanation">{item.question.explanation}</p>
              {displayedEvidence.length > 0 && (
                <details class="evidence-details">
                  <summary>{messages.evidence}</summary>
                  {displayedEvidence.map((ev) => (
                    <p key={`${ev.source_url}-${ev.revision_id}-${ev.locator}`}>
                      <SourceCitation
                        url={ev.source_url}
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
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
