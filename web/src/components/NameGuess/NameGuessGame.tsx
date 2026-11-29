import { useCallback, useEffect, useState } from "preact/hooks";
import "../../styles/global.css";
import "../../styles/games/name-guess.css";
import type { NameGuessPuzzle } from "../../lib/quiz-types";
import { NameGuessArtifactError, loadNameGuessPuzzle } from "../../data/name-guess-loader";
import { NameGuessGameContent } from "./NameGuessGameContent";
import { getMessages } from "../../i18n/registry";
import type { NameGuessGameProps } from "./types";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";

export function NameGuessGame({ puzzle: initialPuzzle, locale, baseUrl }: NameGuessGameProps) {
  const messages = getMessages(locale);
  const t = messages.nameGuess;
  const [loadedPuzzle, setLoadedPuzzle] = useState<NameGuessPuzzle | null>(initialPuzzle ?? null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(initialPuzzle ? "ready" : "loading");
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
      const data = await loadNameGuessPuzzle(baseUrl);
      setLoadedPuzzle(data);
      setStatus("ready");
    } catch (err) {
      setErrorKind(err instanceof NameGuessArtifactError ? err.kind : "invalid");
      setStatus("error");
    }
  }, [initialPuzzle, locale, baseUrl]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (status === "loading") {
    return (
      <section id="name-guess" aria-live="polite" aria-busy="true" class="game-card game-card--wide state name-guess-loading">
        <span class="loader" aria-hidden="true" />
        <p class="text-muted">{t.loading}</p>
      </section>
    );
  }

  if (status === "error" || !loadedPuzzle) {
    const errorMsg = errorKind === "missing" ? t.artifactMissing : t.loadError;
    return (
      <section
        id="name-guess"
        class="game-card game-card--wide state"
        data-testid="game-missing"
        data-error-kind={errorKind ?? "invalid"}
      >
        <p class="state-error">{errorMsg}</p>
        <button type="button" onClick={loadData} class="btn btn-primary" data-testid="game-retry">
          {t.retry}
        </button>
      </section>
    );
  }

  return (
    <>
      <StaleDailyNotice board={loadedPuzzle} locale={locale} />
      <NameGuessGameContent puzzle={loadedPuzzle} locale={locale} t={t} giveUpLabel={messages.giveUp} />
    </>
  );
}
