import { useCallback, useEffect, useState } from "preact/hooks";
import "../../styles/global.css";
import "../../styles/games/word-search.css";
import type { WordSearchPuzzle } from "../../lib/word-search-types";
import { WordSearchArtifactError, loadWordSearchPuzzle } from "../../data/word-search-loader";
import { WordSearchGameContent } from "./WordSearchGameContent";
import { getMessages } from "../../i18n/registry";
import type { WordSearchGameProps } from "./types";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";

export function WordSearchGame({
  puzzle: initialPuzzle,
  locale,
  baseUrl,
  daily = true,
  shareUrl,
  headingLevel = 2,
}: WordSearchGameProps) {
  const t = getMessages(locale).wordSearch;
  const [loadedPuzzle, setLoadedPuzzle] = useState<WordSearchPuzzle | null>(
    initialPuzzle ?? null
  );
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    initialPuzzle ? "ready" : "loading"
  );
  const [errorKind, setErrorKind] = useState<"missing" | "invalid" | undefined>();

  const loadData = useCallback(async () => {
    if (initialPuzzle) {
      setLoadedPuzzle(initialPuzzle);
      setStatus("ready");
      return;
    }
    setStatus("loading");
    setErrorKind(undefined);
    try {
      const data = await loadWordSearchPuzzle(baseUrl);
      setLoadedPuzzle(data);
      setStatus("ready");
    } catch (err) {
      setErrorKind(err instanceof WordSearchArtifactError ? err.kind : "invalid");
      setStatus("error");
    }
  }, [initialPuzzle, locale, baseUrl]);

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

  return (
    <>
      {daily && <StaleDailyNotice board={loadedPuzzle} locale={locale} />}
      <WordSearchGameContent
        puzzle={loadedPuzzle}
        locale={locale}
        daily={daily}
        headingLevel={headingLevel}
        {...(shareUrl !== undefined ? { shareUrl } : {})}
      />
    </>
  );
}
