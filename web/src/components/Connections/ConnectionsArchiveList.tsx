import type { Locale } from "../../lib/quiz-types";
import { ArchiveList } from "../Archive/ArchiveList";

/** @deprecated Prefer ArchiveList with game="connections". Kept for existing tests. */
export function ConnectionsArchiveList({ dates, locale }: { dates: readonly string[]; locale: Locale }) {
  return <ArchiveList game="connections" dates={dates} locale={locale} />;
}
