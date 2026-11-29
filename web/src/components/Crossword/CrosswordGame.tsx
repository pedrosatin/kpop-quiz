import { useCallback, useEffect, useState } from "preact/hooks";
import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/crossword.css";
import {
  CrosswordArtifactError,
  loadCrosswordArchivePuzzle,
  loadCrosswordPuzzle,
  type CrosswordErrorKind,
  type CrosswordPuzzle,
} from "../../data/crossword";
import { getMessages } from "../../i18n/catalog";
import type { Locale } from "../../lib/quiz-types";
import { isArchivedDay } from "../../lib/daily-archive";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";
import { CrosswordGameContent } from "./CrosswordGameContent";

/** Loads today's board and shows the loading, missing, omitted, unavailable and error states around it. */
export function CrosswordGame({
  locale,
  baseUrl,
  archiveDate,
}: {
  locale: Locale;
  baseUrl?: string;
  archiveDate?: string;
}) {
  const messages = getMessages(locale);
  const [puzzle, setPuzzle] = useState<CrosswordPuzzle | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "today">("loading");
  const [errorKind, setErrorKind] = useState<CrosswordErrorKind | undefined>();

  const loadData = useCallback(async () => {
    if (archiveDate && !isArchivedDay(archiveDate)) {
      setStatus("today");
      return;
    }
    setStatus("loading");
    setErrorKind(undefined);
    try {
      setPuzzle(
        archiveDate
          ? await loadCrosswordArchivePuzzle(archiveDate, baseUrl)
          : await loadCrosswordPuzzle(baseUrl),
      );
      setStatus("ready");
    } catch (err) {
      setErrorKind(err instanceof CrosswordArtifactError ? err.kind : "invalid");
      setStatus("error");
    }
  }, [baseUrl, archiveDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (status === "loading") {
    return (
      <section id="crossword" tabIndex={-1} class="game-card game-card--wide state crossword-loading" aria-live="polite" aria-busy="true">
        <span class="loader" aria-hidden="true" />
        <p class="text-muted">{messages.loading}</p>
      </section>
    );
  }

  if (status === "today") {
    return (
      <div id="crossword">
        <ArchiveTodayNotice game="crossword" locale={locale} />
      </div>
    );
  }

  if (status === "error" || !puzzle) {
    const kind = errorKind ?? "invalid";
    const errorMsg = {
      omitted: messages.crosswordOmitted,
      unavailable: messages.crosswordUnavailable,
      missing: messages.crosswordArtifactMissing,
      invalid: messages.loadError,
    }[kind];
    return (
      <section id="crossword" tabIndex={-1} class="game-card game-card--wide state" data-testid="game-missing" data-error-kind={kind} aria-live="polite">
        <p class="state-error">{errorMsg}</p>
        <button type="button" class="btn btn-primary" data-testid="game-retry" onClick={() => { void loadData(); }}>
          {messages.retry}
        </button>
      </section>
    );
  }

  return (
    <>
      {archiveDate ? null : <StaleDailyNotice board={puzzle} locale={locale} />}
      <CrosswordGameContent puzzle={puzzle} locale={locale} messages={messages} archive={Boolean(archiveDate)} />
    </>
  );
}
