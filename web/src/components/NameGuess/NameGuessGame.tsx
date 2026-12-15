import { useSkipTarget } from "../../lib/use-skip-target";
import "../../styles/global.css";
import "../../styles/archive.css";
import "../../styles/games/name-guess.css";
import {
  NameGuessArtifactError,
  loadNameGuessArchivePuzzle,
  loadNameGuessPuzzle,
} from "../../data/name-guess-loader";
import { NameGuessGameContent } from "./NameGuessGameContent";
import { getMessages } from "../../i18n/registry";
import { assertNever } from "../../lib/guards";
import { useDailyBoard } from "../../lib/use-daily-board";
import type { NameGuessGameProps } from "./types";
import { ArchiveTodayNotice } from "../Archive/ArchiveTodayNotice";
import { StaleDailyNotice } from "../Results/StaleDailyNotice";
import { NameGuessLoading } from "./NameGuessLoading";

export function NameGuessGame({ puzzle: initialPuzzle, locale, baseUrl, archiveDate, reserve }: NameGuessGameProps) {
  useSkipTarget("name-guess");
  const messages = getMessages(locale);
  const t = messages.nameGuess;
  const { state, reload } = useDailyBoard({
    initialBoard: initialPuzzle,
    archiveDate,
    baseUrl,
    loadDaily: loadNameGuessPuzzle,
    loadArchive: loadNameGuessArchivePuzzle,
    ErrorType: NameGuessArtifactError,
  });

  switch (state.status) {
    case "loading":
      return <NameGuessLoading reserve={reserve} locale={locale} t={t} giveUpLabel={messages.giveUp} />;
    case "today":
      return (
        <div id="name-guess" tabIndex={-1}>
          <ArchiveTodayNotice game="nameGuess" locale={locale} />
        </div>
      );
    case "error": {
      const errorMsg = state.kind === "missing" ? t.artifactMissing : t.loadError;
      return (
        <section
          id="name-guess"
          tabIndex={-1}
          class="game-card game-card--wide state"
          data-testid="game-missing"
          data-error-kind={state.kind}
        >
          <p class="state-error">{errorMsg}</p>
          <button type="button" onClick={reload} class="btn btn-primary" data-testid="game-retry">
            {t.retry}
          </button>
        </section>
      );
    }
    case "ready":
      return (
        <>
          {archiveDate ? null : <StaleDailyNotice board={state.board} locale={locale} />}
          <NameGuessGameContent
            key={state.board.puzzle_id}
            puzzle={state.board}
            locale={locale}
            t={t}
            giveUpLabel={messages.giveUp}
            archive={Boolean(archiveDate)}
          />
        </>
      );
    default:
      return assertNever(state);
  }
}
