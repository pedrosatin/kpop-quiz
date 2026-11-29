import { sourceMessagesFromCopy, type SourceCopy, type SourceMessages } from "./source";

const copy: SourceCopy = {
    languages: { en: "English", ko: "Korean", ja: "Japanese", pt: "Portuguese", zh: "Chinese", es: "Spanish", fr: "French" },
    wikipedia: (language) => `${language} Wikipedia`,
    wikipediaCode: (code) => `Wikipedia (${code})`,
    projects: { Wikipedia: "Wikipedia", Wikidata: "Wikidata" },
    revision: (id) => `revision ${id}`,
    versionFrom: (date) => `version from ${date}`,
    places: { summary: "in the article summary", infobox: "in the article infobox", unknown: "in the cited passage" },
    properties: {
      P31: "instance of",
      P175: "performer",
      P264: "record label",
      P463: "member of",
      P527: "members",
      P569: "date of birth",
      P571: "formation date",
      P576: "dissolution date",
      P577: "publication date",
    },
    statement: (property) => `in the "${property}" statement`,
    statementCode: (id) => `in statement ${id}`,
    openWikipedia: (site) => `Open this revision on ${site}`,
    openWikidata: "Open this revision on Wikidata",
    openOther: (host) => `Open the source on ${host}`,
  };

export const sourceCopy: SourceMessages = sourceMessagesFromCopy(copy);
