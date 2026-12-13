import { alignLoneLabel } from "../../lib/display-name";
import type { ConnectionsTileProps } from "./types";

/**
 * Splits a name after ":", "-", "." or "/" ("DAILY:" + "DIRECTION"). The
 * tile marks those places as break points that stay off until the name
 * does not fit at the smallest font (see fitTileText).
 */
export function tileNameParts(name: string): string[] {
  return name.replace(/([:\-./])(?=\S)/g, "$1\n").split("\n");
}

export function ConnectionsTile({
  item,
  isSelected,
  disabled = false,
  onToggle,
  locale,
  displayName: displayNameProp,
}: ConnectionsTileProps) {
  const displayName =
    displayNameProp || alignLoneLabel(item.labels[locale], item.canonical_name, item.id, locale);

  let offset = 0;
  const parts = tileNameParts(displayName).map((part) => {
    const start = offset;
    offset += part.length;
    return { part, start };
  });

  return (
    <button
      type="button"
      class={`connections-tile ${isSelected ? "selected" : ""}`}
      aria-pressed={isSelected}
      aria-label={displayName}
      disabled={disabled}
      onClick={() => onToggle(item.id)}
    >
      <span class="connections-tile-text">
        {parts.map(({ part, start }) => (
          <span key={`${start}:${part}`}>
            {start > 0 && <span class="connections-tile-break">{"\u200B"}</span>}
            {part}
          </span>
        ))}
      </span>
    </button>
  );
}
