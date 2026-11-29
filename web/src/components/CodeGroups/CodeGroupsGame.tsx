import { useCallback, useEffect, useState } from "preact/hooks";
import type { Locale } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/catalog";
import {
  CodeGroupsArtifactError,
  loadCodeGroupsArchivePuzzle,
  loadCodeGroupsPuzzle,
  type CodeGroupsPuzzle,
} from "../../data/code-groups";
import { isArchivedDay } from "../../lib/daily-archive";
import { CodeGroupsGameContent } from "./CodeGroupsGameContent";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";
import "../../styles/archive.css";
import "./code-groups.css";

export function CodeGroupsGame({
  locale,
  baseUrl,
  archiveDate,
}: {
  locale: Locale;
  baseUrl?: string;
  archiveDate?: string;
}) {
  const messages = getMessages(locale);
  const [puzzle, setPuzzle] = useState<CodeGroupsPuzzle | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "today">(
    archiveDate ? "loading" : "loading",
  );
  const [errorKind, setErrorKind] = useState<"missing" | "invalid" | undefined>();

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
          ? await loadCodeGroupsArchivePuzzle(archiveDate, baseUrl)
          : await loadCodeGroupsPuzzle(baseUrl),
      );
      setStatus("ready");
    } catch (err) {
      setErrorKind(err instanceof CodeGroupsArtifactError ? err.kind : "invalid");
      setStatus("error");
    }
  }, [locale, baseUrl, archiveDate]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (status === "loading") {
    return (
      <section id="code-groups" tabIndex={-1} class="game-card game-card--wide state code-groups-loading" aria-live="polite" aria-busy="true">
        <span class="loader" aria-hidden="true" />
        <p class="text-muted">{messages.loading}</p>
      </section>
    );
  }

  if (status === "today") {
    return (
      <div id="code-groups">
        <ArchiveTodayNotice game="code" locale={locale} />
      </div>
    );
  }

  if (status === "error" || !puzzle) {
    const errorMsg = errorKind === "missing" ? messages.codeArtifactMissing : messages.loadError;
    return (
      <section
        id="code-groups"
        tabIndex={-1}
        class="game-card game-card--wide state"
        data-testid="game-missing"
        aria-live="polite"
      >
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
      <CodeGroupsGameContent puzzle={puzzle} locale={locale} messages={messages} archive={Boolean(archiveDate)} />
    </>
  );
}
