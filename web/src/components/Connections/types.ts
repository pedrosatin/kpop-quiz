import type {
  ConnectionsCategory,
  ConnectionsItem,
  ConnectionsPuzzle,
  Locale,
} from "../../lib/quiz-types";
import type { RefObject } from "preact";
import type {  Messages  } from "../../i18n/catalog-types";

export type ConnectionsGameStatus = "in_progress" | "won" | "lost";

export type ConnectionsDifficulty = 1 | 2 | 3 | 4;

export type BannerEntrance = "solved" | "revealed";

export interface EnteringBanners {
  kind: BannerEntrance;
  categoryIds: string[];
}

export interface ConnectionsStoredState {
  solvedCategoryIds: string[];
  mistakesRemaining: number;
  guessHistory: string[][];
  gameStatus: ConnectionsGameStatus;
  boardItemIds: string[];
}

export interface GuessResult {
  success: boolean;
  oneAway: boolean;
  /** The same four names were already submitted; no mistake is counted. */
  alreadyGuessed?: boolean;
  category?: ConnectionsCategory;
}

export interface ConnectionsGameProps {
  locale: Locale;
  baseUrl?: string;
  messages?: Messages;
  puzzle?: ConnectionsPuzzle;
  /** An archived day (`YYYY-MM-DD`): its dated board, played as free play. */
  archiveDate?: string;
}

export interface ConnectionsBoardProps {
  categories: ConnectionsCategory[];
  solvedCategoryIds: string[];
  entering?: EnteringBanners | null;
  boardItems: ConnectionsItem[];
  allItems: ConnectionsItem[];
  selectedItemIds: string[];
  onToggleItem: (id: string) => void;
  disabled?: boolean;
  gridRef?: RefObject<HTMLDivElement> | undefined;
  locale: Locale;
  messages: Messages;
}

export interface ConnectionsTileProps {
  item: ConnectionsItem;
  isSelected: boolean;
  disabled?: boolean;
  onToggle: (id: string) => void;
  locale: Locale;
  /** Resolved against the full board so disambiguators stay when needed. */
  displayName?: string | undefined;
}

export interface CategoryBannerProps {
  category: ConnectionsCategory;
  allItems: ConnectionsItem[];
  items?: ConnectionsItem[];
  locale: Locale;
  messages: Messages;
  displayNames?: Map<string, string>;
  enter?: BannerEntrance;
  enterStep?: number;
}

export interface MistakesRemainingProps {
  mistakesRemaining: number;
  maxMistakes?: number;
  messages: Messages;
  /** Off screen but still read by screen readers, as at the end of the game. */
  hiddenVisually?: boolean;
}

export interface ConnectionsResultsProps {
  puzzle: ConnectionsPuzzle;
  gameStatus: ConnectionsGameStatus;
  guessHistory: string[][];
  mistakesRemaining: number;
  /** Called after the share text reaches the clipboard. */
  onCopied?: () => void;
  /** Called when neither the share sheet nor the clipboard took the text. */
  onShareFailed?: () => void;
  titleRef?: RefObject<HTMLHeadingElement> | undefined;
  locale: Locale;
  messages: Messages;
  /** Board of an archived day: shares that day's page and offers the archive instead of the next game. */
  archive?: boolean;
  enter?: boolean;
}

/**
 * Share-text symbols per difficulty level. Banner colors live in
 * connections.css (.connections-banner-level-N) and use the --color-level-N tokens.
 */
export const DIFFICULTY_COLORS: Record<ConnectionsDifficulty, { emoji: string; mono: string }> = {
  1: { emoji: "🟨", mono: "①" },
  2: { emoji: "🟩", mono: "②" },
  3: { emoji: "🟦", mono: "③" },
  4: { emoji: "🟪", mono: "④" },
};
