import { sourceMessagesFromCopy, type SourceCopy, type SourceMessages } from "./source";

const copy: SourceCopy = {
    languages: { en: "inglês", ko: "coreano", ja: "japonês", pt: "português", zh: "chinês", es: "espanhol", fr: "francês" },
    wikipedia: (language) => `Wikipédia em ${language}`,
    wikipediaCode: (code) => `Wikipédia (${code})`,
    projects: { Wikipedia: "Wikipédia", Wikidata: "Wikidata" },
    revision: (id) => `revisão ${id}`,
    versionFrom: (date) => `versão de ${date}`,
    places: { summary: "no resumo do artigo", infobox: "na caixa de informações do artigo", unknown: "no trecho citado" },
    properties: {
      P31: "tipo de item",
      P175: "intérprete",
      P264: "gravadora",
      P463: "membro de",
      P527: "integrantes",
      P569: "data de nascimento",
      P571: "data de criação",
      P576: "data de dissolução",
      P577: "data de lançamento",
    },
    statement: (property) => `na declaração "${property}"`,
    statementCode: (id) => `na declaração ${id}`,
    openWikipedia: (site) => `Abrir esta revisão na ${site}`,
    openWikidata: "Abrir esta revisão no Wikidata",
    openOther: (host) => `Abrir a fonte em ${host}`,
  };

export const sourceCopy: SourceMessages = sourceMessagesFromCopy(copy);
