import { useCallback, useEffect, useState } from "preact/hooks";
import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/word-search.css";
import type { WordSearchPuzzle } from "../../lib/word-search-types";
import {
  WordSearchArtifactError,
  loadWordSearchArchivePuzzle,
  loadWordSearchPuzzle,
} from "../../data/word-search-loader";
import { WordSearchGameContent } from "./WordSearchGameContent";
import { getMessages } from "../../i18n/registry";
import { isArchivedDay } from "../../lib/daily-archive";
import type { WordSearchGameProps } from "./types";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";

export function WordSearchGame({
  puzzle: initialPuzzle,
  locale,
  baseUrl,
  daily = true,
  shareUrl,
  headingLevel = 2,
  archiveDate,
}: WordSearchGameProps) {
  const t = getMessages(locale).wordSearch;
  const [loadedPuzzle, setLoadedPuzzle] = useState<WordSearchPuzzle | null>(
    initialPuzzle ?? null
  );
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "today">(
    initialPuzzle && !archiveDate ? "ready" : "loading"
  );
  const [errorKind, setErrorKind] = useState<"missing" | "invalid" | undefined>();

  const loadData = useCallback(async () => {
    if (archiveDate && !isArchivedDay(archiveDate)) {
      setStatus("today");
      return;
    }
    if (initialPuzzle) {
      setLoadedPuzzle(initialPuzzle);
      setStatus("ready");
      return;
    }
    setStatus("loading");
    setErrorKind(undefined);
    try {
      const data = archiveDate
        ? await loadWordSearchArchivePuzzle(archiveDate, baseUrl)
        : await loadWordSearchPuzzle(baseUrl);
      setLoadedPuzzle(data);
      setStatus("ready");
    } catch (err) {
      setErrorKind(err instanceof WordSearchArtifactError ? err.kind : "invalid");
      setStatus("error");
    }
  }, [initialPuzzle, locale, baseUrl, archiveDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (status === "loading") {
    return (
      <section
        id="word-search"
        aria-live="polite"
        aria-busy="true"
        class="game-card game-card--wide state word-search-state word-search-loading"
      >
        <span class="loader" aria-hidden="true" />
        <p class="loading-message">{t.loading}</p>
      </section>
    );
  }

  if (status === "today") {
    return (
      <div id="word-search">
        <ArchiveTodayNotice game="wordSearch" locale={locale} />
      </div>
    );
  }

  if (status === "error" || !loadedPuzzle) {
    const errorMsg = errorKind === "missing" ? t.artifactMissing : t.loadError;
    return (
      <section
        id="word-search"
        class="game-card game-card--wide state word-search-state"
        data-testid="game-missing"
        data-error-kind={errorKind ?? "invalid"}
      >
        <p class="state-error">{errorMsg}</p>
        <button
          type="button"
          onClick={loadData}
          class="btn btn-primary"
          data-testid="game-retry"
        >
          {t.retry}
        </button>
      </section>
    );
  }

  const archive = Boolean(archiveDate);
  return (
    <>
      {daily && !archive ? <StaleDailyNotice board={loadedPuzzle} locale={locale} /> : null}
      <WordSearchGameContent
        puzzle={loadedPuzzle}
        locale={locale}
        daily={daily}
        archive={archive}
        headingLevel={headingLevel}
        {...(shareUrl !== undefined ? { shareUrl } : {})}
      />
    </>
  );
}
