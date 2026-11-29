import { useCallback, useEffect, useState } from "preact/hooks";
import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/connections.css";
import type { ConnectionsPuzzle } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import { QuizState } from "../Quiz/QuizState";
import {
  ConnectionsArtifactError,
  loadConnectionsArchivePuzzle,
  loadConnectionsPuzzle,
} from "../../data/connections-loader";
import { isArchivedDay } from "../../lib/daily-archive";
import type { ConnectionsGameProps } from "./types";
import { ConnectionsGameContent, SUBMIT_GUARD_MS } from "./ConnectionsGameContent";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";

export { SUBMIT_GUARD_MS };

export function ConnectionsGame({
  locale,
  baseUrl,
  messages: propMessages,
  puzzle: initialPuzzle,
  archiveDate,
}: ConnectionsGameProps) {
  const messages = propMessages ?? getMessages(locale);
  const [loadedPuzzle, setLoadedPuzzle] = useState<ConnectionsPuzzle | null>(initialPuzzle ?? null);
  const [status, setStatus] = useState<"loading" | "ready" | "error" | "today">(
    initialPuzzle && !archiveDate ? "ready" : "loading",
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
        ? await loadConnectionsArchivePuzzle(archiveDate, baseUrl)
        : await loadConnectionsPuzzle(baseUrl);
      setLoadedPuzzle(data);
      setStatus("ready");
    } catch (err) {
      setErrorKind(err instanceof ConnectionsArtifactError ? err.kind : "invalid");
      setStatus("error");
    }
  }, [initialPuzzle, locale, baseUrl, archiveDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (status === "loading") {
    return (
      <div id="connections">
        <QuizState message={messages.loading} busy={true} wide className="connections-loading" />
      </div>
    );
  }

  if (status === "today") {
    return (
      <div id="connections">
        <ArchiveTodayNotice game="connections" locale={locale} />
      </div>
    );
  }

  if (status === "error" || !loadedPuzzle) {
    const errorMsg = errorKind === "missing" ? messages.artifactMissing : messages.loadError;
    return (
      <div id="connections">
        <QuizState message={errorMsg} actionLabel={messages.retry} onAction={loadData} wide errorKind={errorKind ?? "invalid"} />
      </div>
    );
  }

  return (
    <>
      {archiveDate ? null : <StaleDailyNotice board={loadedPuzzle} locale={locale} />}
      <ConnectionsGameContent
        puzzle={loadedPuzzle}
        locale={locale}
        messages={messages}
        onReload={loadData}
        archive={Boolean(archiveDate)}
      />
    </>
  );
}
