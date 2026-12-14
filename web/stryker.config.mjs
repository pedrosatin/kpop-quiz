// Stryker configuration for critical pure game and domain modules.
export default {
  testRunner: "vitest",
  vitest: { configFile: "vitest.mutation.config.ts" },
  plugins: ["@stryker-mutator/vitest-runner"],
  // Only the pure rules of the games: scoring, guess checking, the daily set and streaks.
  mutate: [
    "src/components/Quiz/scoring.ts",
    "src/components/CodeGroups/code-groups-state.ts",
    "src/components/Timeline/timeline-game-state.ts",
    "src/components/WordSearch/word-search-match.ts",
    "src/lib/daily-set.ts",
    "src/lib/player-stats.ts",
  ],
  reporters: ["clear-text", "progress", "html", "json"],
  htmlReporter: { fileName: "reports/mutation/index.html" },
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  concurrency: 4,
  // The score is informative; a low one does not fail the run.
  thresholds: { high: 80, low: 60, break: null },
};
