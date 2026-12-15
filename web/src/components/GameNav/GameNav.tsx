import { ResultMarkIcon } from "../Results/ResultMarkIcon";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Messages, SeoRouteKey } from "../../i18n/catalog-types";
import { getMessages } from "../../i18n/registry";
import type { DailyGameState } from "../../lib/daily-progress";
import { trapTabFocus } from "../../lib/focus-trap";
import type { Locale } from "../../lib/quiz-types";
import { GameIcon } from "./GameIcon";
import { useDailyGameStates } from "./use-daily-game-states";

export interface GameNavItem {
  key: SeoRouteKey;
  label: string;
  href: string;
  isActive: boolean;
}

export const GAMES_HUB_ID = "games";

function gameStateText(game: SeoRouteKey, state: DailyGameState, messages: Messages): string {
  if (state === "done") return messages.gameStateDone;
  if (state === "playing") return messages.gameStatePlaying;
  if (state === "off") return messages.gameStateOff;
  return messages.gameBlurb[game];
}

export function GameLink({
  game,
  state = "todo",
  messages,
  testId,
}: {
  game: GameNavItem;
  state?: DailyGameState | undefined;
  messages: Messages;
  testId?: string;
}) {
  const stateText = gameStateText(game.key, state, messages);
  return (
    <a
      href={game.href}
      class="game-link"
      data-state={state}
      data-testid={testId}
      data-astro-prefetch
      aria-label={`${game.label}, ${stateText}`}
      aria-current={game.isActive ? "page" : undefined}
    >
      <GameIcon game={game.key} />
      <span class="game-link-text">
        <span class="game-link-name">{game.label}</span>
        <span class="game-link-sub">
          {state === "done" && <span aria-hidden="true"><ResultMarkIcon correct /></span>}
          {stateText}
        </span>
      </span>
    </a>
  );
}

function GamesButtonIcon() {
  return (
    <svg class="games-button-icon" aria-hidden="true" viewBox="0 0 20 20" width="18" height="18" fill="currentColor" focusable="false">
      <rect x="2" y="2" width="7" height="7" rx="2" />
      <rect x="11" y="2" width="7" height="7" rx="2" />
      <rect x="2" y="11" width="7" height="7" rx="2" />
      <rect x="11" y="11" width="7" height="7" rx="2" />
    </svg>
  );
}

export function GamesMenu({ games, locale }: { games: GameNavItem[]; locale: Locale }) {
  const messages = getMessages(locale);
  const daily = useDailyGameStates();
  const [hydrated, setHydrated] = useState(false);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setOpen(false), []);

  useEffect(() => setHydrated(true), []);

  useLayoutEffect(() => {
    if (!open) return;
    const panel = panelRef.current;
    const trigger = triggerRef.current;
    if (panel && trigger) {
      if (window.matchMedia?.("(min-width: 48rem)").matches) {
        const triggerBox = trigger.getBoundingClientRect();
        const x = Math.round(triggerBox.left + triggerBox.width / 2 - panel.offsetLeft);
        panel.style.transformOrigin = `${Math.min(Math.max(x, 0), panel.offsetWidth)}px 0px`;
      } else {
        panel.style.removeProperty("transform-origin");
      }
    }
    closeRef.current?.focus({ preventScroll: true });
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setOpen(false);
        return;
      }
      trapTabFocus(event, panelRef.current);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      trigger?.focus({ preventScroll: true });
    };
  }, [open]);

  const hubHref = `${games.find((game) => game.key === "quiz")?.href ?? "/"}#${GAMES_HUB_ID}`;
  const content = (
    <>
      <GamesButtonIcon />
      <span class="games-button-text">{messages.gamesMenuButton}</span>
      <span class="games-button-count" aria-hidden="true">
        {daily ? `${daily.done}/${daily.total}` : ""}
      </span>
    </>
  );

  return (
    <div class="games-menu">
      {hydrated ? (
        <button
          type="button"
          class="btn btn-secondary btn-sm games-button"
          data-testid="games-menu-button"
          ref={triggerRef}
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls="games-panel"
          aria-label={daily ? messages.gamesMenuLabel(daily.done, daily.total) : messages.gamesMenuButton}
          onClick={() => setOpen(true)}
        >
          {content}
        </button>
      ) : (
        <a class="btn btn-secondary btn-sm games-button" data-testid="games-menu-button" href={hubHref}>
          {content}
        </a>
      )}
      <div /* oxlint-disable-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Escape já fecha o diálogo pelo teclado; o clique no fundo é atalho de mouse */
        class="games-backdrop modal-enter"
        data-reduced-motion="fade"
        hidden={!open}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
      >
        <div
          id="games-panel"
          class="games-panel modal-enter"
          data-reduced-motion="fade"
          role={open ? "dialog" : undefined}
          aria-modal={open ? "true" : undefined}
          aria-labelledby="games-panel-title"
          data-testid="games-panel"
          ref={panelRef}
        >
          <div class="modal-header">
            <div class="games-panel-heading">
              <h2 id="games-panel-title" class="modal-title">{messages.gamesMenuTitle}</h2>
              <p class="games-panel-progress">
                {daily ? messages.gamesMenuProgress(daily.done, daily.total) : " "}
              </p>
            </div>
            <button
              type="button"
              class="btn btn-ghost btn-icon modal-close"
              aria-label={messages.gamesMenuClose}
              onClick={close}
              ref={closeRef}
            >
              <ResultMarkIcon correct={false} />
            </button>
          </div>
          <nav aria-label={messages.gameNavLabel}>
            <ul class="games-list">
              {games.map((game) => (
                <li key={game.key}>
                  <GameLink game={game} state={daily?.states[game.key]} messages={messages} testId={`games-panel-${game.key}`} />
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </div>
  );
}
