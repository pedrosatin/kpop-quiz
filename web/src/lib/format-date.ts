import type { Locale } from "./quiz-types";

/** A `YYYY-MM-DD` calendar date as "7 de nov. de 2026" or "Nov 7, 2026". */
export function formatCalendarDate(isoDate: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "pt-BR" ? "pt-BR" : "en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  }).format(new Date(`${isoDate}T00:00:00Z`));
}

/**
 * The calendar day of an ISO-8601 UTC instant (`…Z`), formatted like
 * {@link formatCalendarDate}. Returns ``null`` when the instant is missing
 * or malformed so callers can fall back to a date-less citation.
 */
export function formatRevisionTimestamp(
  timestamp: string | null | undefined,
  locale: Locale,
): string | null {
  if (typeof timestamp !== "string" || timestamp.length < 10) return null;
  const day = timestamp.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const parsed = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(parsed.valueOf()) || parsed.toISOString().slice(0, 10) !== day) {
    return null;
  }
  return formatCalendarDate(day, locale);
}
