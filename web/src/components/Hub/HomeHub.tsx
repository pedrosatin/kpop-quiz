import { activeOverallStreak } from "../../lib/active-streak";
import { loadPlayerStats } from "../../lib/player-stats";
import { useState } from "preact/hooks";
import { getMessages } from "../../i18n/registry";
import type { Locale } from "../../lib/quiz-types";
import { GameLink, GAMES_HUB_ID, type GameNavItem } from "../GameNav/GameNav";
import { useDailyGameStates } from "../GameNav/use-daily-game-states";
import { Quiz, type QuizStage } from "../Quiz/Quiz";
import type { QuizDecadeValue } from "../Quiz/url-params";

export function hubDateLabel(today: string, locale: Locale): string {
  const label = new Intl.DateTimeFormat(locale === "pt-BR" ? "pt-BR" : "en-US", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${today}T00:00:00Z`));
  return label.charAt(0).toLocaleUpperCase(locale) + label.slice(1);
}

export function HomeHub({
  locale,
  games,
  initialAvailableDecades = [],
}: {
  locale: Locale;
  games: GameNavItem[];
  initialAvailableDecades?: QuizDecadeValue[];
}) {
  const messages = getMessages(locale);
  const daily = useDailyGameStates();
  const streak = daily ? activeOverallStreak(loadPlayerStats().overall, daily.today) : 0;
  const [stage, setStage] = useState<QuizStage>("hub");

  return (
    <div class="home-hub" id={GAMES_HUB_ID} data-stage={stage} data-testid="home-hub">
      <div class="hub-head">
        <p class="hub-meta" data-testid="hub-meta">
          {daily ? (
            <>
              <span>{hubDateLabel(daily.today, locale)}</span>
              {" "}
              <span>{messages.gamesMenuProgress(daily.done, daily.total)}</span>
              {streak > 0 && (
                <>
                  {" "}
                  <span>{messages.activeStreak(streak)}</span>
                </>
              )}
            </>
          ) : (
            " "
          )}
        </p>
        <h1 id="page-title" class="hub-title">{messages.hubTitle}</h1>
      </div>
      <Quiz
        locale={locale}
        initialAvailableDecades={initialAvailableDecades}
        layout="feature"
        onStageChange={setStage}
      />
      <nav class="hub-games" aria-label={messages.gameNavLabel}>
        <ul class="hub-games-list">
          {games.filter((game) => game.key !== "quiz").map((game) => (
            <li key={game.key}>
              <GameLink game={game} state={daily?.states[game.key]} messages={messages} testId={`hub-game-${game.key}`} />
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
