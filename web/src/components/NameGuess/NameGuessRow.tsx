import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { NameGuessTile } from "./NameGuessTile";
import type { LetterStatus, NameGuessTranslations, TileStatus } from "./types";

interface NameGuessRowProps {
  wordLength: number;
  guess?: string | undefined;
  feedback?: LetterStatus[] | undefined;
  isCurrent?: boolean | undefined;
  currentInput?: string | undefined;
  revealing?: boolean | undefined;
  onRevealed?: (() => void) | undefined;
  rowIndex: number;
  t: NameGuessTranslations;
}

export function revealDelays(length: number): number[] {
  const delays = [0];
  for (let gap = 70; delays.length < length; gap = Math.max(30, gap - 10)) {
    delays.push(delays[delays.length - 1]! + gap);
  }
  return delays;
}

function useRevealEnd(row: RefObject<HTMLDivElement>, revealing: boolean, onEnd?: () => void): void {
  useEffect(() => {
    if (!revealing || !onEnd) return;
    const cells = Array.from(row.current?.children ?? []);
    const animations = cells.flatMap((cell) => cell.getAnimations?.() ?? []);
    if (animations.length === 0) {
      onEnd();
      return;
    }
    let live = true;
    void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => {
      if (live) onEnd();
    });
    return () => {
      live = false;
    };
  }, [revealing]);
}

export function NameGuessRow({
  wordLength,
  guess,
  feedback,
  isCurrent,
  currentInput = "",
  revealing = false,
  onRevealed,
  rowIndex,
  t,
}: NameGuessRowProps) {
  const row = useRef<HTMLDivElement>(null);
  useRevealEnd(row, revealing, onRevealed);
  const delays = revealing ? revealDelays(wordLength) : [];
  const tiles = [];

  for (let i = 0; i < wordLength; i++) {
    let letter = "";
    let status: TileStatus = "empty";

    if (guess && feedback) {
      letter = guess[i] || "";
      status = feedback[i] || "empty";
    } else if (isCurrent) {
      letter = currentInput[i] || "";
      status = letter ? "active" : "empty";
    }

    tiles.push(
      <NameGuessTile
        key={i}
        letter={letter}
        status={status}
        position={i}
        revealDelay={delays[i]}
        t={t}
      />
    );
  }

  return (
    <div
      ref={row}
      role="group"
      aria-label={t.rowAria(rowIndex + 1)}
      class="name-guess-row"
    >
      {tiles}
    </div>
  );
}
