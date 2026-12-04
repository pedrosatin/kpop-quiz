import type { JSX } from "preact";
import type { SeoRouteKey } from "../../i18n/catalog-types";

const PATHS: Record<SeoRouteKey, JSX.Element> = {
  quiz: (
    <>
      <path d="M8.5 9a3.5 3.5 0 1 1 4.9 3.2c-.9.4-1.4 1.1-1.4 2.1v.4" />
      <path d="M12 18.5h.01" />
    </>
  ),
  grid: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="3" />
      <path d="M4 9.5h16M4 14.5h16M9.5 4v16M14.5 4v16" />
    </>
  ),
  connections: (
    <>
      <circle cx="7" cy="7" r="2.6" />
      <circle cx="17" cy="7" r="2.6" />
      <circle cx="7" cy="17" r="2.6" />
      <circle cx="17" cy="17" r="2.6" />
      <path d="M9.6 7h4.8M7 9.6v4.8" />
    </>
  ),
  nameGuess: (
    <>
      <rect x="2.5" y="8" width="5.5" height="8" rx="1.5" />
      <rect x="9.3" y="8" width="5.5" height="8" rx="1.5" />
      <rect x="16" y="8" width="5.5" height="8" rx="1.5" />
    </>
  ),
  wordSearch: (
    <>
      <circle cx="10.5" cy="10.5" r="5.5" />
      <path d="M15 15l5 5" />
    </>
  ),
  mapPilot: (
    <>
      <path d="M12 21s6.5-6 6.5-11a6.5 6.5 0 0 0-13 0c0 5 6.5 11 6.5 11Z" />
      <circle cx="12" cy="10" r="2.3" />
    </>
  ),
  timeline: (
    <>
      <path d="M12 3v18" />
      <circle cx="12" cy="7" r="2.2" />
      <circle cx="12" cy="17" r="2.2" />
      <path d="M14.5 7H20M4 17h5.5" />
    </>
  ),
  code: (
    <>
      <circle cx="5" cy="12" r="2.2" />
      <circle cx="10" cy="12" r="2.2" />
      <circle cx="15" cy="12" r="2.2" />
      <circle cx="20" cy="12" r="1.2" />
    </>
  ),
  crossword: <path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z" />,
  strands: (
    <>
      <path d="M5 18 10 8l4 8 5-10" />
      <circle cx="5" cy="18" r="1.8" />
      <circle cx="19" cy="6" r="1.8" />
    </>
  ),
};

export function GameIcon({ game, size = 22 }: { game: SeoRouteKey; size?: number }) {
  return (
    <span class={`game-icon game-icon--${game}`} aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        width={size}
        height={size}
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        focusable="false"
      >
        {PATHS[game]}
      </svg>
    </span>
  );
}
