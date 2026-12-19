import type { Locale } from "../lib/quiz-types";
import type {  SeoMeta  } from "./catalog-types";

export interface GroupFactCitation {
  label: string;
  /** Absolute URL of the cited revision. */
  sourceUrl: string;
  revisionId: number;
}

export interface GroupPageCopy {
  meta: SeoMeta;
  kicker: string;
  title: string;
  intro: string;
  onThisPage: string;
  onThisPageSteps: string[];
  aboutHeading: string;
  /** Static body paragraphs; together with other sections they exceed 300 words. */
  about: string[];
  factsHeading: string;
  facts: GroupFactCitation[];
  rosterHeading: string;
  currentMembersHeading: string;
  formerMembersHeading: string;
  /** Display names for the roster, in stable order. */
  currentMembers: string[];
  formerMembers: Array<{ name: string; note: string }>;
  quizHeading: string;
  quizIntro: string;
  wordSearchHeading: string;
  wordSearchIntro: string;
  dailyGamesHeading: string;
  dailyGamesIntro: string;
  sourcesHeading: string;
  sourcesNote: string;
  skipLink: string;
}

const SKZ_SOURCE =
  "https://en.wikipedia.org/w/index.php?curid=56048389&oldid=1374455149";
const SKZ_REVID = 1374455149;

const strayKidsPt: GroupPageCopy = {
  meta: {
    title: "Quiz K-pop Stray Kids com fontes",
    description:
      "Quiz de K-pop do Stray Kids com 10 perguntas citáveis, caça-palavras dos integrantes e links para os jogos diários.",
  },
  kicker: "10 perguntas e caça-palavras",
  title: "Quiz de K-pop: Stray Kids",
  intro:
    "Teste o que você sabe sobre o Stray Kids em 10 perguntas e ache os integrantes no caça-palavras. Cada resposta mostra a fonte.",
  onThisPage: "Nesta página",
  onThisPageSteps: [
    "Responda o quiz de 10 perguntas.",
    "Ache os integrantes no caça-palavras.",
    "Confira os fatos do grupo, cada um com o link da revisão.",
  ],
  aboutHeading: "Sobre o Stray Kids",
  about: [
    "O Stray Kids é um grupo de K-pop formado em 2017 na Coreia do Sul. Ano de formação, país de origem e gravadoras aparecem logo abaixo, cada um com o link da revisão da Wikipédia em inglês de onde o fato saiu.",
    "Hoje são oito integrantes: Bang Chan, Lee Know, Changbin, Hyunjin, Han, Felix, Seungmin e I.N. Kim Woo-jin aparece separado, porque o vínculo com o grupo termina em 28 de outubro de 2019. Aqui você só encontra fatos que o projeto conferiu e publicou, sem biografias e sem datas de outras fontes.",
    "As datas de nascimento dos oito integrantes atuais também foram conferidas, e é delas que saem as perguntas de idade e de quem nasceu primeiro. Os lançamentos ligados ao grupo entram nas perguntas de discografia. Por enquanto só Noeasy, de 2021, tem data conferida: dá para uma pergunta de ordem, mas ainda não para uma Linha do Tempo do grupo.",
    "O caça-palavras segue a regra do caça-palavras diário: valem nomes com pelo menos três letras, sem contar pontos e espaços. Por isso I.N, que vira IN, fica de fora. Han entra como Han-Jisung, outro nome do integrante já publicado, porque um nome de três letras acaba aparecendo sem querer no meio da grade. Os outros seis integrantes atuais entram pelo nome artístico, e Kim Woo-jin, que já saiu do grupo, também fica de fora.",
  ],
  factsHeading: "Fatos do grupo",
  facts: [
    { label: "Formado em 2017", sourceUrl: SKZ_SOURCE, revisionId: SKZ_REVID },
    { label: "País de origem: Coreia do Sul", sourceUrl: SKZ_SOURCE, revisionId: SKZ_REVID },
    { label: "Gravadora: JYP Entertainment", sourceUrl: SKZ_SOURCE, revisionId: SKZ_REVID },
    { label: "Gravadora: Epic Records Japan", sourceUrl: SKZ_SOURCE, revisionId: SKZ_REVID },
    { label: "Gravadora: Republic Records", sourceUrl: SKZ_SOURCE, revisionId: SKZ_REVID },
  ],
  rosterHeading: "Integrantes",
  currentMembersHeading: "Atuais",
  formerMembersHeading: "Ex-integrantes",
  currentMembers: [
    "Bang Chan",
    "Lee Know",
    "Changbin",
    "Hyunjin",
    "Han",
    "Felix",
    "Seungmin",
    "I.N",
  ],
  formerMembers: [
    {
      name: "Kim Woo-jin",
      note: "Vínculo documentado até 28 de outubro de 2019.",
    },
  ],
  quizHeading: "Quiz de 10 perguntas",
  quizIntro:
    "Dez perguntas sobre discografia, integrantes, idades e lançamentos. Cada resposta mostra a fonte.",
  wordSearchHeading: "Caça-palavras dos integrantes",
  wordSearchIntro:
    "Ache sete integrantes atuais na grade. I.N fica de fora porque o caça-palavras só aceita nomes com três letras ou mais, e Han aparece como Han-Jisung.",
  dailyGamesHeading: "Jogos diários de K-pop",
  dailyGamesIntro:
    "Cada jogo tem um desafio novo por dia, igual para todo mundo. Os links abaixo levam ao desafio de hoje.",
  sourcesHeading: "De onde vêm os dados",
  sourcesNote:
    "Os fatos vêm do Wikidata (CC0) e da Wikipédia (CC BY-SA 4.0). Cada fato acima e cada resposta do quiz citam a revisão usada.",
  skipLink: "Ir para o quiz de Stray Kids",
};

const strayKidsEn: GroupPageCopy = {
  meta: {
    title: "Stray Kids K-pop quiz with sources",
    description:
      "A Stray Kids K-pop quiz with 10 citable questions, a member word search, and links to the daily games.",
  },
  kicker: "10 questions and a word search",
  title: "K-pop quiz: Stray Kids",
  intro:
    "Test what you know about Stray Kids in 10 questions and find the members in the word search. Every answer shows its source.",
  onThisPage: "On this page",
  onThisPageSteps: [
    "Play the 10-question quiz.",
    "Find the members in the word search.",
    "Check the group facts, each with its revision link.",
  ],
  aboutHeading: "About Stray Kids",
  about: [
    "Stray Kids is a K-pop group formed in 2017 in South Korea. The formation year, country of origin and record labels are listed just below, each with a link to the English Wikipedia revision the fact came from.",
    "There are eight members today: Bang Chan, Lee Know, Changbin, Hyunjin, Han, Felix, Seungmin and I.N. Kim Woo-jin is listed separately because the membership ends on 28 October 2019. You only find facts here that the project checked and published, with no biographies and no dates from other sources.",
    "The birth dates of all eight current members were checked too, and they drive the questions about ages and who was born first. Releases linked to the group show up in the discography questions. For now only Noeasy, from 2021, has a checked date: enough for one ordering question, but not yet for a Stray Kids Timeline.",
    "The word search follows the daily word-search rule: names need at least three letters, not counting dots and spaces. That is why I.N, which becomes IN, is left out. Han appears as Han-Jisung, another published name for the member, because a three-letter name keeps turning up by accident across the grid. The other six current members use their stage names, and Kim Woo-jin, who has left the group, is left out too.",
  ],
  factsHeading: "Group facts",
  facts: [
    { label: "Formed in 2017", sourceUrl: SKZ_SOURCE, revisionId: SKZ_REVID },
    { label: "Country of origin: South Korea", sourceUrl: SKZ_SOURCE, revisionId: SKZ_REVID },
    { label: "Record label: JYP Entertainment", sourceUrl: SKZ_SOURCE, revisionId: SKZ_REVID },
    { label: "Record label: Epic Records Japan", sourceUrl: SKZ_SOURCE, revisionId: SKZ_REVID },
    { label: "Record label: Republic Records", sourceUrl: SKZ_SOURCE, revisionId: SKZ_REVID },
  ],
  rosterHeading: "Members",
  currentMembersHeading: "Current",
  formerMembersHeading: "Former members",
  currentMembers: [
    "Bang Chan",
    "Lee Know",
    "Changbin",
    "Hyunjin",
    "Han",
    "Felix",
    "Seungmin",
    "I.N",
  ],
  formerMembers: [
    {
      name: "Kim Woo-jin",
      note: "Documented membership until 28 October 2019.",
    },
  ],
  quizHeading: "10-question quiz",
  quizIntro:
    "Ten questions about discography, members, ages and releases. Every answer shows its source.",
  wordSearchHeading: "Member word search",
  wordSearchIntro:
    "Find seven current members in the grid. I.N is left out because the word search only takes names of three letters or more, and Han appears as Han-Jisung.",
  dailyGamesHeading: "Daily K-pop games",
  dailyGamesIntro:
    "Every game has a new challenge each day, the same for everyone. The links below take you to today's.",
  sourcesHeading: "Where the data comes from",
  sourcesNote:
    "The facts come from Wikidata (CC0) and Wikipedia (CC BY-SA 4.0). Each fact above and each quiz answer cites the revision used.",
  skipLink: "Skip to the Stray Kids quiz",
};

const COPY: Record<string, Record<Locale, GroupPageCopy>> = {
  "stray-kids": { "pt-BR": strayKidsPt, en: strayKidsEn },
};

export function getGroupPageCopy(slug: string, locale: Locale): GroupPageCopy {
  const byLocale = COPY[slug];
  if (!byLocale) throw new Error(`no group page copy for slug ${slug}`);
  return byLocale[locale];
}

/** Rough word count of the static group prose (about + intro + section blurbs). */
export function groupPageWordCount(copy: GroupPageCopy): number {
  const text = [
    copy.intro,
    ...copy.about,
    copy.quizIntro,
    copy.wordSearchIntro,
    copy.dailyGamesIntro,
    copy.sourcesNote,
  ].join(" ");
  return text.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

export function groupFactRevisionLabel(locale: Locale, revisionId: number): string {
  return locale === "pt-BR" ? `revisão ${revisionId}` : `revision ${revisionId}`;
}
