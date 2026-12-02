import type { Locale } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";

export interface StatsMetrics {
  played: number;
  winRate: number;
  currentStreak: number;
  maxStreak: number;
  graceDayUsed?: boolean;
  /** Overall tab only: completed daily sets. */
  dailySetsCompleted?: number;
}

export interface StatsSummaryProps {
  metrics: StatsMetrics;
  locale: Locale;
}

export function StatsSummary({ metrics, locale }: StatsSummaryProps) {
  const messages = getMessages(locale);
  const count = new Intl.NumberFormat(locale);
  return (
    <div class="result-stats stats-summary-grid">
      <div class="result-stat">
        <span class="result-stat-value">{count.format(metrics.played)}</span>
        <span class="result-stat-label">{messages.statsPlayed}</span>
      </div>
      <div class="result-stat">
        <span class="result-stat-value">{metrics.winRate}%</span>
        <span class="result-stat-label">{messages.statsWinRate}</span>
      </div>
      <div class="result-stat">
        <span class="result-stat-value">{count.format(metrics.currentStreak)}</span>
        <span class="result-stat-label">{messages.statsCurrentStreak}</span>
        {metrics.currentStreak > 0 && metrics.graceDayUsed ? (
          <span class="result-stat-label">{messages.statsGraceDayUsed}</span>
        ) : null}
      </div>
      <div class="result-stat">
        <span class="result-stat-value">{count.format(metrics.maxStreak)}</span>
        <span class="result-stat-label">{messages.statsMaxStreak}</span>
      </div>
      {metrics.dailySetsCompleted !== undefined ? (
        <div class="result-stat" data-testid="stats-daily-sets">
          <span class="result-stat-value">{count.format(metrics.dailySetsCompleted)}</span>
          <span class="result-stat-label">{messages.statsDailySets}</span>
        </div>
      ) : null}
    </div>
  );
}
