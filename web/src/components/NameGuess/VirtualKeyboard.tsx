import type { LetterStatus, NameGuessTranslations } from "./types";

interface VirtualKeyboardProps {
  keyStatuses: Record<string, LetterStatus>;
  onChar: (char: string) => void;
  onEnter: () => void;
  onBackspace: () => void;
  t: NameGuessTranslations;
}

function ActionIcon({ enter }: { enter: boolean }) {
  return (
    <svg class="keyboard-key-icon" aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      {enter ? (
        <path d="M20 5v7a3 3 0 0 1-3 3H5m4-4-4 4 4 4" />
      ) : (
        <>
          <path d="M21 5H9l-6 7 6 7h12a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1Z" />
          <path d="m11 9 6 6m0-6-6 6" />
        </>
      )}
    </svg>
  );
}

const KEYBOARD_ROWS = [
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
  ["ENTER", "Z", "X", "C", "V", "B", "N", "M", "BACKSPACE"],
];

function KeyboardKey({
  keyId,
  label,
  status,
  isSpecial,
  onActivate,
  onSubmitEnter,
}: {
  keyId: string;
  label: string;
  status: LetterStatus | undefined;
  isSpecial: boolean;
  onActivate: () => void;
  onSubmitEnter: (e: KeyboardEvent) => void;
}) {
  const statusClass = status ? `key-${status}` : "";
  const actionClass = isSpecial ? "key-action" : "";
  return (
    <button
      type="button"
      tabIndex={isSpecial ? 0 : -1}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onActivate}
      onKeyDown={isSpecial ? undefined : onSubmitEnter}
      aria-label={label}
      class={`keyboard-key ${actionClass} ${statusClass}`.trim()}
      data-key={keyId}
      data-status={status || undefined}
    >
      {isSpecial ? <ActionIcon enter={keyId === "ENTER"} /> : label}
    </button>
  );
}

export function VirtualKeyboard({
  keyStatuses,
  onChar,
  onEnter,
  onBackspace,
  t,
}: VirtualKeyboardProps) {
  function submitOnEnter(e: KeyboardEvent) {
    if (e.key !== "Enter" || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    onEnter();
  }

  function handleKeyClick(key: string) {
    if (key === "ENTER") onEnter();
    else if (key === "BACKSPACE") onBackspace();
    else onChar(key);
  }

  return (
    <div role="group" aria-label={t.keyboardAria} class="virtual-keyboard">
      {KEYBOARD_ROWS.map((row) => (
        <div key={row[0]} class="keyboard-row">
          {row.map((key) => {
            const isSpecial = key === "ENTER" || key === "BACKSPACE";
            const label = key === "ENTER" ? t.enter : key === "BACKSPACE" ? t.backspace : key;
            return (
              <KeyboardKey
                key={key}
                keyId={key}
                label={label}
                status={keyStatuses[key]}
                isSpecial={isSpecial}
                onActivate={() => handleKeyClick(key)}
                onSubmitEnter={submitOnEnter}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}
