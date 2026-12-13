import { useCallback, useEffect, useState } from "preact/hooks";
import { isArchivedDay } from "./daily-archive";

export type DailyBoardState<T, E extends string = "missing" | "invalid"> =
  | { status: "loading" }
  | { status: "today" }
  | { status: "ready"; board: T }
  | { status: "error"; kind: E };

export interface UseDailyBoardOptions<T, E extends string> {
  initialBoard?: T | undefined;
  archiveDate?: string | undefined;
  baseUrl?: string | undefined;
  loadDaily: (baseUrl?: string) => Promise<T>;
  loadArchive: (date: string, baseUrl?: string) => Promise<T>;
  ErrorType: new (kind: E) => Error & { readonly kind: E };
}

/** Loads a daily or archived game board into a single discriminated-union state. */
export function useDailyBoard<T, E extends string = "missing" | "invalid">({
  initialBoard,
  archiveDate,
  baseUrl,
  loadDaily,
  loadArchive,
  ErrorType,
}: UseDailyBoardOptions<T, E | "invalid">): {
  state: DailyBoardState<T, E | "invalid">;
  reload: () => void;
} {
  const [state, setState] = useState<DailyBoardState<T, E | "invalid">>(() =>
    initialBoard && !archiveDate
      ? { status: "ready", board: initialBoard }
      : { status: "loading" },
  );

  const load = useCallback(async () => {
    if (archiveDate && !isArchivedDay(archiveDate)) {
      setState({ status: "today" });
      return;
    }
    if (initialBoard) {
      setState({ status: "ready", board: initialBoard });
      return;
    }
    setState({ status: "loading" });
    try {
      const board = archiveDate
        ? await loadArchive(archiveDate, baseUrl)
        : await loadDaily(baseUrl);
      setState({ status: "ready", board });
    } catch (err) {
      setState({
        status: "error",
        kind: err instanceof ErrorType ? err.kind : "invalid",
      });
    }
  }, [initialBoard, archiveDate, baseUrl, loadDaily, loadArchive, ErrorType]);

  const reload = useCallback(() => {
    void load();
  }, [load]);

  useEffect(reload, [reload]);

  return { state, reload };
}
