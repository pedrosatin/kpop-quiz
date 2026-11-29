import type {  Messages  } from "../../i18n/catalog-types";
import type { CriterionFit } from "./grid-criterion-fit";

export type GridFeedback =
  | { kind: "right"; name: string; n: number }
  | {
      kind: "wrong";
      name: string;
      n: number;
      rowLabel: string;
      colLabel: string;
      fit: CriterionFit;
    }
  | { kind: "repeat"; name: string; n: number }
  | { kind: "copied" | "shareFailed"; n: number };

export function gridBarState(isComplete: boolean, feedback: GridFeedback | null): string {
  if (isComplete) return "";
  if (feedback?.kind === "right") return " is-correct";
  if (feedback?.kind === "wrong") return " is-incorrect";
  return "";
}

export function GridFeedbackMessage({
  isComplete,
  feedback,
  guessesLeft,
  solvedCount,
  messages,
}: {
  isComplete: boolean;
  feedback: GridFeedback | null;
  guessesLeft: number;
  solvedCount: number;
  messages: Messages;
}) {
  if (isComplete) {
    if (feedback?.kind === "copied") {
      return <p key={feedback.n}>{messages.copiedToClipboard}</p>;
    }
    if (feedback?.kind === "shareFailed") {
      return <p key={feedback.n}>{messages.shareFailed}</p>;
    }
    return null;
  }

  if (feedback?.kind === "repeat") {
    return (
      <p key={feedback.n} class="game-actions-title grid-repeat">
        <span class="grid-verdict">{messages.gridAlreadyTried(feedback.name)}</span>
        <span class="grid-catalog-limit"> {messages.gridNoGuessSpent}</span>
        <span class="visually-hidden"> {messages.gridGuessesLeft(guessesLeft)}.</span>
      </p>
    );
  }

  if (feedback?.kind === "right") {
    return (
      <p key={feedback.n} class="game-actions-title">
        <span class="grid-verdict">{messages.gridGuessRight(feedback.name)}</span>
        <span class="visually-hidden">
          {" "}
          {messages.gridGuessesLeft(guessesLeft)}. {messages.gridCorrectCount(solvedCount, 9)}.
        </span>
      </p>
    );
  }

  if (feedback?.kind === "wrong") {
    return (
      <p key={feedback.n} class="game-actions-title grid-refused">
        <span class="grid-verdict">
          {messages.gridGuessWrongFit(feedback.name, feedback.rowLabel, feedback.colLabel, feedback.fit)}
        </span>
        <span class="grid-catalog-limit"> {messages.gridCatalogLimit}</span>
        <span class="visually-hidden">
          {" "}
          {messages.gridGuessesLeft(guessesLeft)}. {messages.gridCorrectCount(solvedCount, 9)}.
        </span>
      </p>
    );
  }

  return <p class="game-actions-hint">{messages.gridHint}</p>;
}
