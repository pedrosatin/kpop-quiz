import type { Locale } from "../lib/quiz-types";
import { gameAbout as gameAboutEn } from "./game-about-en";
import { gameAbout as gameAboutPt } from "./game-about-pt-BR";

export type GameAboutKey = "grid" | "connections" | "nameGuess" | "wordSearch" | "mapPilot" | "timeline" | "code" | "crossword" | "strands";

export interface GameAboutFaq {
  question: string;
  answer: string;
}

export interface GameAboutCopy {
  howToPlayHeading: string;
  dataSourcesHeading: string;
  faqHeading: string;
  howToPlay: string[];
  dataSourcesSummary: string;
  dataSources: string[];
  faq: GameAboutFaq[];
}

export interface GameAboutMessages {
  dataSourcesDetailsLabel: string;
  games: Record<GameAboutKey, GameAboutCopy>;
}

export const gameAbout: Record<Locale, GameAboutMessages> = {
  "pt-BR": gameAboutPt,
  en: gameAboutEn,
};
