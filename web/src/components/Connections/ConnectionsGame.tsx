import { useCallback, useEffect, useState } from "preact/hooks";
import "../../styles/global.css";
import "../../styles/games/connections.css";
import type { ConnectionsPuzzle } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import { QuizState } from "../Quiz/QuizState";
import {
  ConnectionsArtifactError,
  loadConnectionsArchivePuzzle,
  loadConnectionsPuzzle,
} from "../../data/connections-loader";
import { CONNECTIONS_ARCHIVE_PATHS, isArchivedDay } from "../../lib/connections-archive";
import { seoRoute } from "../../lib/seo-routes";
import type { ConnectionsGameProps } from "./types";
import { ConnectionsGameContent, SUBMIT_GUARD_MS } from "./ConnectionsGameContent";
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
    const base = import.meta.env.BASE_URL.replace(/\/$/, "");
    return (
      <div id="connections">
        <section class="game-card game-card--wide state connections-archive-today" data-testid="archive-today">
          <p>{messages.connectionsArchive.todayNotice}</p>
          <div class="connections-archive-actions">
            <a class="btn btn-primary" href={`${base}${seoRoute("connections", locale).path}`}>
              {messages.connectionsArchive.playToday}
            </a>
            <a class="btn btn-secondary" href={`${base}${CONNECTIONS_ARCHIVE_PATHS[locale]}`}>
              {messages.connectionsArchive.otherDays}
            </a>
          </div>
        </section>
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
