import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Locale } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import {
  loadPlayerStats,
  type GameId,
  type PlayerStats,
} from "../../lib/player-stats";
import { StatsTabs } from "./StatsTabs";
import { StatsSummary } from "./StatsSummary";
import { StatsDistribution } from "./StatsDistribution";
import { StatsPortability } from "./StatsPortability";

export type StatsTabId = "overall" | GameId;

export interface StatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  locale: Locale;
  initialTab?: StatsTabId;
  stats?: PlayerStats;
  /**
   * The control that opened the window; it gets focus back on close. Without
   * it (or while it is null), focus goes back to the element that had focus
   * when the window opened.
   */
  returnFocusRef?: { readonly current: HTMLElement | null };
}

function trapTabFocus(e: KeyboardEvent, modal: HTMLDivElement | null) {
  if (e.key !== "Tab" || !modal) return;
  const focusableElements = modal.querySelectorAll<HTMLElement>(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
  );
  if (focusableElements.length === 0) return;

  const firstElement = focusableElements[0];
  const lastElement = focusableElements[focusableElements.length - 1];
  if (e.shiftKey && document.activeElement === firstElement) {
    e.preventDefault();
    lastElement?.focus();
  } else if (!e.shiftKey && document.activeElement === lastElement) {
    e.preventDefault();
    firstElement?.focus();
  }
}

export function StatsModal({
  isOpen,
  onClose,
  locale,
  initialTab = "overall",
  stats: propStats,
  returnFocusRef,
}: StatsModalProps) {
  const messages = getMessages(locale);
  const [activeTab, setActiveTab] = useState<StatsTabId>(initialTab);
  const [loadedStats, setLoadedStats] = useState<PlayerStats>(() => propStats || loadPlayerStats());

  const modalRef = useRef<HTMLDivElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const previouslyFocusedRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (isOpen) {
      setLoadedStats(propStats || loadPlayerStats());
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab, propStats]);

  useLayoutEffect(() => {
    if (!isOpen) return;

    previouslyFocusedRef.current = document.activeElement as HTMLElement | null;

    const timer = setTimeout(() => {
      if (modalRef.current?.contains(document.activeElement)) return;
      closeBtnRef.current?.focus();
    }, 30);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }

      trapTabFocus(e, modalRef.current);
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", handleKeyDown);
      (returnFocusRef?.current ?? previouslyFocusedRef.current)?.focus({ preventScroll: true });
    };
  }, [isOpen, onClose, returnFocusRef]);

  const currentStats = propStats || loadedStats;

  const currentMetrics = useMemo(() => {
    if (activeTab === "overall") {
      const { played, won, currentStreak, maxStreak } = currentStats.overall;
      const winRate = played > 0 ? Math.round((won / played) * 100) : 0;
      return {
        played,
        won,
        winRate,
        currentStreak,
        maxStreak,
        dailySetsCompleted: currentStats.dailySetsCompleted ?? 0,
        graceDayUsed: currentStats.overall.graceDayUsed === true,
      };
    }
    const game = currentStats.games[activeTab];
    const played = game?.played ?? 0;
    const won = game?.won ?? 0;
    const currentStreak = game?.currentStreak ?? 0;
    const maxStreak = game?.maxStreak ?? 0;
    const winRate = played > 0 ? Math.round((won / played) * 100) : 0;
    return { played, won, winRate, currentStreak, maxStreak, graceDayUsed: game?.graceDayUsed === true };
  }, [activeTab, currentStats]);

  if (!isOpen) return null;

  return (
    <div
      class="modal-backdrop modal-enter"
      data-reduced-motion="fade"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        class="modal-card modal-enter stats-modal-card"
        data-reduced-motion="fade"
        role="dialog"
        aria-modal="true"
        aria-labelledby="stats-modal-title"
        ref={modalRef}
      >
        <header class="modal-header">
          <h2 id="stats-modal-title" class="modal-title">
            {messages.statsTitle}
          </h2>
          <button
            type="button"
            class="btn btn-ghost btn-icon modal-close"
            onClick={onClose}
            aria-label={messages.statsClose}
            ref={closeBtnRef}
          >
            ✕
          </button>
        </header>

        <StatsTabs activeTab={activeTab} onSelect={setActiveTab} locale={locale} />

        <div
          role="tabpanel"
          id={`stats-panel-${activeTab}`}
          aria-labelledby={`stats-tab-${activeTab}`}
          class="stats-tab-panel"
        >
          <StatsSummary metrics={currentMetrics} locale={locale} />
          <p class="stats-win-rule">{messages.statsWinRule[activeTab]}</p>
          <p class="stats-streak-help">
            {activeTab === "overall" ? messages.statsOverallStreakHelp : messages.statsGameStreakHelp}
          </p>
          <p class="stats-streak-help">{messages.statsGraceDayHelp}</p>
          {activeTab === "name-guess" && (
            <StatsDistribution stats={currentStats} locale={locale} />
          )}
        </div>

        <StatsPortability locale={locale} onStatsChange={setLoadedStats} />
      </div>
    </div>
  );
}
