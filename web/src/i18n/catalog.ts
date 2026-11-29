import type { Locale } from "../lib/quiz-types";
import { messages as messagesEn } from "./messages-en";
import { messages as messagesPt } from "./messages-pt-BR";
import { provideMessages, getMessages as getRegisteredMessages } from "./registry";
import type { Messages } from "./catalog-types";

export type {
  SeoRouteKey,
  ArchiveGameKey,
  SkipLinkKey,
  SeoMeta,
  NameGuessMessages,
  WordSearchMessages,
  StrandsMessages,
  Messages,
  ReportAnswerMessages,
} from "./catalog-types";

provideMessages("pt-BR", messagesPt);
provideMessages("en", messagesEn);

export function getMessages(locale: Locale): Messages {
  return getRegisteredMessages(locale);
}
