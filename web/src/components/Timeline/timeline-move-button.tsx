import type { MoveDirection } from "./timeline-board-state";

interface TimelineMoveButtonProps {
  eventId: string;
  direction: MoveDirection;
  label: string;
  disabled: boolean;
  onMove: (byPointer: boolean) => void;
}

const ARROWS: Record<MoveDirection, string> = { up: "↑", down: "↓" };

function ignoreRepeat(e: KeyboardEvent) {
  if (e.repeat) e.preventDefault();
}

/** A card's up or down button. Its id is where the board puts focus back after a move. */
export function TimelineMoveButton({ eventId, direction, label, disabled, onMove }: TimelineMoveButtonProps) {
  return (
    <button
      type="button"
      id={`timeline-move-${direction}-${eventId}`}
      class={`btn btn-icon timeline-btn timeline-btn-${direction}`}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        if (!disabled) onMove(e.detail > 0);
      }}
      onKeyDown={ignoreRepeat}
    >
      {ARROWS[direction]}
    </button>
  );
}
