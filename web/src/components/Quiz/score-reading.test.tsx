import { render, screen } from "@testing-library/preact";
import { describe, expect, it, vi } from "vitest";
import { getMessages } from "../../i18n/catalog";
import { QuizResult } from "./QuizResult";
import { quizScoreReading } from "./score-reading";

const pt = getMessages("pt-BR");
const en = getMessages("en");

const boundaries = [0, 3, 4, 6, 7, 9, 10] as const;

describe("quizScoreReading", () => {
  it.each([
    [0, pt.quizScoreReadingLow],
    [3, pt.quizScoreReadingLow],
    [4, pt.quizScoreReadingMid],
    [6, pt.quizScoreReadingMid],
    [7, pt.quizScoreReadingHigh],
    [9, pt.quizScoreReadingHigh],
    [10, pt.quizScoreReadingPerfect],
  ] as const)("returns the PT line for %i/10", (correct, text) => {
    expect(quizScoreReading(pt, correct, 10)).toBe(text);
  });

  it.each([
    [0, en.quizScoreReadingLow],
    [3, en.quizScoreReadingLow],
    [4, en.quizScoreReadingMid],
    [6, en.quizScoreReadingMid],
    [7, en.quizScoreReadingHigh],
    [9, en.quizScoreReadingHigh],
    [10, en.quizScoreReadingPerfect],
  ] as const)("returns the EN line for %i/10", (correct, text) => {
    expect(quizScoreReading(en, correct, 10)).toBe(text);
  });
});

describe("QuizResult score reading", () => {
  it.each(boundaries)("shows the PT reading for %i/10 on the result screen", (correct) => {
    render(
      <QuizResult
        score={correct * 100}
        messages={pt}
        locale="pt-BR"
        onRestart={vi.fn<() => void>()}
        totalQuestions={10}
        correctCount={correct}
        feedbackEligible={false}
      />,
    );
    expect(screen.getByTestId("quiz-score-reading")).toHaveTextContent(quizScoreReading(pt, correct, 10));
  });

  it.each(boundaries)("shows the EN reading for %i/10 on the result screen", (correct) => {
    render(
      <QuizResult
        score={correct * 100}
        messages={en}
        locale="en"
        onRestart={vi.fn<() => void>()}
        totalQuestions={10}
        correctCount={correct}
        feedbackEligible={false}
      />,
    );
    expect(screen.getByTestId("quiz-score-reading")).toHaveTextContent(quizScoreReading(en, correct, 10));
  });
});
