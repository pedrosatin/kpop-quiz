import type { Locale } from "./quiz-types";

export const WIKIDATA_SOURCE = {
  label: "Wikidata · CC0",
  url: "https://www.wikidata.org/wiki/Wikidata:Copyright",
};

export const WIKIPEDIA_SOURCE = {
  label: "Wikipedia · CC BY-SA 4.0",
  url: "https://creativecommons.org/licenses/by-sa/4.0/",
};

export const MAP_SOURCES_NOTE: Record<Locale, string> = {
  "pt-BR": "Fontes do jogo de mapa: agenda oficial da YG; eventos MusicBrainz e Wikidata · CC0; mapa Natural Earth · domínio público.",
  en: "Map game sources: official YG schedule; MusicBrainz and Wikidata · CC0; Natural Earth map · public domain.",
};
