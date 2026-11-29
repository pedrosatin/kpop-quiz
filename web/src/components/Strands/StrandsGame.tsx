import { useCallback, useEffect, useState } from "preact/hooks";
import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/word-search.css";
import "../../styles/games/strands.css";
import type { StrandsPuzzle } from "../../lib/strands-types";
import {
  StrandsArtifactError,
  type StrandsArtifactKind,
  loadStrandsArchivePuzzle,
  loadStrandsPuzzle,
} from "../../data/strands-loader";
import { getMessages } from "../../i18n/registry";
import { isArchivedDay } from "../../lib/daily-archive";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";
import { StrandsGameContent } from "./StrandsGameContent";
import type { StrandsGameProps } from "./types";

/**
 * Loads today's Strands board and shows loading, missing, incompatible,
 * offline and invalid states around it.
 */
export function StrandsGame({
  puzzle: initialPuzzle,
  locale,
  baseUrl,
  daily = true,
  headingLevel = 2,
  archiveDate,
}: StrandsGameProps) {
  const t = getMessages(locale).strands;
  const [loadedPuzzle, setLoadedPuzzle] = useState<StrandsPuzzle | null>(
    initialPuzzle ?? null,
  );
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "today">(
    initialPuzzle && !archiveDate ? "ready" : "loading",
  );
  const [errorKind, setErrorKind] = useState<StrandsArtifactKind | undefined>();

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
        ? await loadStrandsArchivePuzzle(archiveDate, baseUrl)
        : await loadStrandsPuzzle(baseUrl);
      setLoadedPuzzle(data);
      setStatus("ready");
    } catch (err) {
      setErrorKind(err instanceof StrandsArtifactError ? err.kind : "invalid");
      setStatus("error");
    }
  }, [initialPuzzle, locale, baseUrl, archiveDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (status === "loading") {
    return (
      <section
        id="strands"
        tabIndex={-1}
        aria-live="polite"
        aria-busy="true"
        class="game-card game-card--wide state strands-state strands-loading"
        data-testid="strands-loading"
      >
        <span class="loader" aria-hidden="true" />
        <p class="loading-message">{t.loading}</p>
      </section>
    );
  }

  if (status === "today") {
    return (
      <div id="strands">
        <ArchiveTodayNotice game="strands" locale={locale} />
      </div>
    );
  }

  if (status === "error" || !loadedPuzzle) {
    const kind = errorKind ?? "invalid";
    const errorMsg =
      kind === "missing"
        ? t.artifactMissing
        : kind === "offline"
          ? t.offline
          : kind === "incompatible"
            ? t.incompatibleVersion
            : t.loadError;
    return (
      <section
        id="strands"
        tabIndex={-1}
        class="game-card game-card--wide state strands-state"
        data-testid="game-missing"
        data-error-kind={kind}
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
      <StrandsGameContent
        puzzle={loadedPuzzle}
        locale={locale}
        daily={daily}
        archive={archive}
        headingLevel={headingLevel}
      />
    </>
  );
}
