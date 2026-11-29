import type { Locale } from "../lib/quiz-types";
import type { Messages } from "./catalog-types";

const cache: Partial<Record<Locale, Messages>> = {};

export function provideMessages(locale: Locale, messages: Messages): void {
  cache[locale] = messages;
}

export function peekMessages(locale: Locale): Messages | undefined {
  return cache[locale];
}

export function getMessages(locale: Locale): Messages {
  const hit = cache[locale];
  if (hit) return hit;
  throw new Error(`i18n messages for ${locale} are not loaded yet`);
}
