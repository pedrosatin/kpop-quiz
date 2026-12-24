import mainDailySet from "../../public/data/daily-set.json";

const nextDailySets = import.meta.glob("../../public/data/next/daily-set.json", {
  eager: true,
  import: "default",
});

export type PublishedDailyDates = {
  main: string | null;
  next: string | null;
};

export type DailyOrigin = "main" | "next";

function referenceDateOf(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const date = (value as { reference_date?: unknown }).reference_date;
  return typeof date === "string" ? date : null;
}

const builtIn: PublishedDailyDates = Object.freeze({
  main: referenceDateOf(mainDailySet),
  next: referenceDateOf(Object.values(nextDailySets)[0]),
});

const vitestQuietDates: PublishedDailyDates | null =
  typeof process !== "undefined" && Boolean(process.env.VITEST)
    ? { main: null, next: null }
    : null;

let override: PublishedDailyDates | null = vitestQuietDates;

export function publishedDailyDates(): PublishedDailyDates {
  return override ?? builtIn;
}

export function setPublishedDailyDatesForTests(dates: PublishedDailyDates | null): void {
  override = dates === null ? vitestQuietDates : dates;
}

export function preferredDailyOrigin(
  today: string,
  dates: PublishedDailyDates = publishedDailyDates(),
): DailyOrigin | null {
  if (dates.next === today) return "next";
  if (dates.main === today) return "main";
  return null;
}

export function dailyOriginPrefix(origin: DailyOrigin): string {
  return origin === "next" ? "next/" : "";
}

export function preferredDailyPath(
  filename: string,
  today: string,
  dates: PublishedDailyDates = publishedDailyDates(),
): string | null {
  const origin = preferredDailyOrigin(today, dates);
  if (origin === "next") return `next/${filename}`;
  if (origin === "main") return filename;
  return null;
}
