import type { Locale } from "./quiz-types";
import type { GameAboutKey } from "../i18n/game-about";
import type { SeoRouteKey } from "../i18n/catalog-types";

export const RELATED_GAMES = {
  grid: ["connections", "quiz"],
  connections: ["grid", "nameGuess"],
  nameGuess: ["wordSearch", "connections"],
  wordSearch: ["nameGuess", "connections"],
  mapPilot: ["timeline", "quiz"],
  timeline: ["mapPilot", "quiz"],
  code: ["timeline", "connections"],
  crossword: ["wordSearch", "nameGuess"],
  strands: ["wordSearch", "crossword"],
} as const satisfies Record<GameAboutKey, readonly SeoRouteKey[]>;

export const RELATED_GAMES_HEADING: Record<Locale, string> = {
  "pt-BR": "Outros jogos de K-pop para experimentar",
  en: "More K-pop games to try",
};
