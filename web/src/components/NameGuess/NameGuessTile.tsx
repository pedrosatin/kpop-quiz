import type { NameGuessTranslations, TileStatus } from "./types";

interface NameGuessTileProps {
  letter: string;
  status: TileStatus;
  position: number;
  revealDelay?: number | undefined;
  t: NameGuessTranslations;
}

export function NameGuessTile({
  letter,
  status,
  position,
  revealDelay,
  t,
}: NameGuessTileProps) {
  let tileLabel = t.emptyTile(position + 1);

  if (status === "active") {
    tileLabel = t.activeTile(position + 1, letter);
  } else if (status === "correct") {
    tileLabel = t.correctTile(position + 1, letter);
  } else if (status === "present") {
    tileLabel = t.presentTile(position + 1, letter);
  } else if (status === "absent") {
    tileLabel = t.absentTile(position + 1, letter);
  }

  const reveal = revealDelay === undefined
    ? {}
    : { "data-reveal": "", "data-reduced-motion": "fade", style: `--ng-reveal-delay: ${revealDelay}ms` };

  return (
    <div
      role="img"
      aria-label={tileLabel}
      class={`name-guess-cell is-${status}`}
      data-status={status}
      {...reveal}
    >
      {letter}
    </div>
  );
}
