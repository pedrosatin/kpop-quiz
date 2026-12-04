import { useEffect, useState } from "preact/hooks";
import type { SeoRouteKey } from "../../i18n/catalog-types";
import { dailyReferenceDate } from "../../data/daily-artifact";
import { loadDailySetRequirement } from "../../data/daily-set-loader";
import { DAILY_DONE_EVENT, dailyGameStates, type DailyGameState } from "../../lib/daily-progress";
import { DAILY_STARTED_EVENT } from "../../lib/daily-started";

export interface DailyGamesSnapshot {
  today: string;
  states: Record<SeoRouteKey, DailyGameState>;
  done: number;
  total: number;
}

export function summarizeDailyStates(
  today: string,
  states: Record<SeoRouteKey, DailyGameState>,
): DailyGamesSnapshot {
  const values = Object.values(states);
  return {
    today,
    states,
    done: values.filter((state) => state === "done").length,
    total: values.filter((state) => state !== "off").length,
  };
}

export function useDailyGameStates(): DailyGamesSnapshot | null {
  const [snapshot, setSnapshot] = useState<DailyGamesSnapshot | null>(null);

  useEffect(() => {
    const today = dailyReferenceDate();
    let omitted: ReadonlySet<SeoRouteKey> = new Set();
    const finishedHere = new Set<SeoRouteKey>();
    let cancelled = false;
    const refresh = () => {
      const states = dailyGameStates(today, omitted);
      for (const key of finishedHere) {
        if (states[key] !== "off") states[key] = "done";
      }
      setSnapshot(summarizeDailyStates(today, states));
    };
    const markDone = (event: Event) => {
      finishedHere.add((event as CustomEvent<SeoRouteKey>).detail);
      refresh();
    };

    refresh();
    void loadDailySetRequirement(undefined, today).then((requirement) => {
      if (cancelled || requirement.omitted.size === 0) return;
      omitted = requirement.omitted;
      refresh();
    });
    window.addEventListener(DAILY_DONE_EVENT, markDone);
    window.addEventListener(DAILY_STARTED_EVENT, refresh);
    return () => {
      cancelled = true;
      window.removeEventListener(DAILY_DONE_EVENT, markDone);
      window.removeEventListener(DAILY_STARTED_EVENT, refresh);
    };
  }, []);

  return snapshot;
}
