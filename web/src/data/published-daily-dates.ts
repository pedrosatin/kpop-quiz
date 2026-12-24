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

export function datesFromModuleMaps(
  mainModules: Record<string, unknown>,
  nextModules: Record<string, unknown>,
): PublishedDailyDates {
  return {
    main: referenceDateOf(Object.values(mainModules)[0]),
    next: referenceDateOf(Object.values(nextModules)[0]),
  };
}

function bakedDatesFromGlob(): PublishedDailyDates {
  try {
    const mainDailySets = import.meta.glob("../../public/data/daily-set.json", {
      eager: true,
      import: "default",
    });
    const nextDailySets = import.meta.glob("../../public/data/next/daily-set.json", {
      eager: true,
      import: "default",
    });
    return datesFromModuleMaps(mainDailySets, nextDailySets);
  } catch {
    return { main: null, next: null };
  }
}

const builtIn: PublishedDailyDates = Object.freeze(bakedDatesFromGlob());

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
