import { useCallback, useEffect, useState } from "preact/hooks";
import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/timeline.css";
import type { TimelinePuzzle } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import { QuizState } from "../Quiz/QuizState";
import { TimelineArtifactError, loadTimelineArchivePuzzle, loadTimelinePuzzle } from "../../data/timeline-loader";
import { TimelineGameContent } from "./TimelineGameContent";
import type { TimelineGameProps } from "./types";
import { isArchivedDay } from "../../lib/daily-archive";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";

export function TimelineGame({
  locale,
  baseUrl,
  messages: propMessages,
  puzzle: initialPuzzle,
  archiveDate,
}: TimelineGameProps) {
  const messages = propMessages ?? getMessages(locale);
  const [loadedPuzzle, setLoadedPuzzle] = useState<TimelinePuzzle | null>(initialPuzzle ?? null);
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
        ? await loadTimelineArchivePuzzle(archiveDate, baseUrl)
        : await loadTimelinePuzzle(baseUrl);
      setLoadedPuzzle(data);
      setStatus("ready");
    } catch (err) {
      setErrorKind(err instanceof TimelineArtifactError ? err.kind : "invalid");
      setStatus("error");
    }
  }, [initialPuzzle, locale, baseUrl, archiveDate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (status === "loading") {
    return (
      <div id="timeline">
        <QuizState message={messages.loading} busy={true} wide className="timeline-loading" />
      </div>
    );
  }

  if (status === "today") {
    return (
      <div id="timeline">
        <ArchiveTodayNotice game="timeline" locale={locale} />
      </div>
    );
  }

  if (status === "error" || !loadedPuzzle) {
    const errorMsg = errorKind === "missing" ? messages.artifactMissing : messages.loadError;
    return (
      <div id="timeline">
        <QuizState message={errorMsg} actionLabel={messages.retry} onAction={loadData} wide errorKind={errorKind ?? "invalid"} />
      </div>
    );
  }

  return (
    <>
      {archiveDate ? null : <StaleDailyNotice board={loadedPuzzle} locale={locale} />}
      <TimelineGameContent
        puzzle={loadedPuzzle}
        locale={locale}
        archive={Boolean(archiveDate)}
      />
    </>
  );
}

export type { TimelineGameProps };
