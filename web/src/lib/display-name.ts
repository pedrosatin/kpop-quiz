
import overrideTable from "../data/display-label-overrides.json" with { type: "json" };
import type { Locale } from "./quiz-types";

interface LabelOverride {
  qid: string;
  locale: string;
  published: string;
  display: string;
}

const OVERRIDES = new Map<string, LabelOverride>(
  (overrideTable.overrides as LabelOverride[]).map((entry) => [
    `${entry.qid}:${entry.locale}`,
    entry,
  ]),
);

const ZERO_WIDTH_RE = /[\u200B\u200C\u200D\uFEFF]/g;

export function stripZeroWidth(name: string): string {
  return name.replace(ZERO_WIDTH_RE, "");
}

/** The reviewed spelling, only while the label still reads as published. */
export function applyDisplayOverride(
  label: string,
  id: string | null | undefined,
  locale: Locale | null | undefined,
): string {
  const cleaned = stripZeroWidth(label);
  if (!id || !locale) return cleaned;
  const override = OVERRIDES.get(`${id}:${locale}`);
  return override && override.published === cleaned ? override.display : cleaned;
}

const TRAILING_DISAMBIG =
  /\s+\((?:grupo(?:\s+musical)?(?:\s+sul-coreano)?|banda|group(?:\s+sul-coreano)?|musical\s+group|band|girl\s+group|boy\s+band|south\s+korean\s+band|south\s+korean\s+group)\)$/i;

export function stripTrailingDisambiguator(name: string): string {
  return stripZeroWidth(name).replace(TRAILING_DISAMBIG, "").trim();
}

function caseKey(value: string): string {
  return value.toLocaleLowerCase("en-US");
}

export function resolveDisplayLabels(
  entries: ReadonlyArray<{
    label?: string | null | undefined;
    canonical: string;
    id?: string | undefined;
  }>,
  locale?: Locale,
): string[] {
  const names = entries.map(({ id, label, canonical }) => {
    const raw = stripZeroWidth((label ?? "").trim() || canonical);
    return { id, raw, stripped: stripTrailingDisambiguator(raw) };
  });
  const counts = new Map<string, number>();
  for (const { stripped } of names) {
    const key = caseKey(stripped);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return names.map(({ id, raw, stripped }) => {
    const chosen = (counts.get(caseKey(stripped)) ?? 0) > 1 ? raw : stripped;
    return applyDisplayOverride(chosen, id, locale);
  });
}

/**
 * A label shown without its peers. Stripping a disambiguator needs the other
 * labels published together, so a lone label never loses its suffix here;
 * only a reviewed override applies.
 */
export function alignLoneLabel(
  label: string | null | undefined,
  canonical: string,
  id?: string,
  locale?: Locale,
): string {
  return applyDisplayOverride(
    stripZeroWidth((label ?? "").trim() || canonical),
    id,
    locale,
  );
}

/** Build id → display name for a pool that publishes `names` or `labels`. */
export function buildLocalizedDisplayNames(
  items: ReadonlyArray<{
    id: string;
    canonical_name: string;
    names?: Partial<Record<Locale, string>>;
    labels?: Partial<Record<Locale, string>>;
  }>,
  locale: Locale,
): Map<string, string> {
  const resolved = resolveDisplayLabels(
    items.map((item) => ({
      label: item.names?.[locale] ?? item.labels?.[locale] ?? null,
      canonical: item.canonical_name,
      id: item.id,
    })),
    locale,
  );
  const map = new Map<string, string>();
  items.forEach((item, index) => {
    map.set(item.id, resolved[index] ?? item.canonical_name);
  });
  return map;
}
