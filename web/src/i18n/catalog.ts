import { dailyShareHeader } from "../lib/daily-challenge";
import { formatCalendarDate } from "../lib/format-date";
import type { GameId } from "../lib/player-stats";
import type { Locale, PlayMode } from "../lib/quiz-types";
import { gameAbout, type GameAboutMessages } from "./game-about";
import { sourceCopy, type SourceMessages } from "./source";

export type SeoRouteKey = "quiz" | "grid" | "connections" | "nameGuess" | "wordSearch" | "mapPilot" | "timeline" | "code" | "crossword" | "strands";

/** Daily board games that keep an archive of past days (ADR 055). */
export type ArchiveGameKey =
  | "grid"
  | "connections"
  | "nameGuess"
  | "wordSearch"
  | "timeline"
  | "code"
  | "crossword"
  | "strands";

export type SkipLinkKey = SeoRouteKey | "privacy" | "notFound";

export interface SeoMeta {
  title: string;
  description: string;
}

export interface NameGuessMessages {
  title: string;
  subtitle: string;
  attemptsLeft: string;
  enter: string;
  backspace: string;
  notEnoughLetters: string;
  /** Said once when a letter is typed into a full row. */
  tooManyLetters: (length: number) => string;
  notInWordList: string;
  alreadyGuessed: string;
  wonTitle: string;
  lostTitle: string;
  targetWas: string;
  copied: string;
  /** Shown when neither the share sheet nor the clipboard took the result. */
  shareFailed: string;
  shareTextLabel: string;
  highContrast: string;
  showSource: string;
  hideSource: string;
  debutYear: string;
  agency: string;
  members: string;
  loading: string;
  loadError: string;
  artifactMissing: string;
  retry: string;
  boardAria: string;
  rowAria: (row: number) => string;
  emptyTile: (pos: number) => string;
  activeTile: (pos: number, letter: string) => string;
  correctTile: (pos: number, letter: string) => string;
  presentTile: (pos: number, letter: string) => string;
  absentTile: (pos: number, letter: string) => string;
  keyboardAria: string;
}

export interface WordSearchMessages {
  title: string;
  gridLabel: string;
  wordsHeading: string;
  wordsFound: string;
  timerLabel: string;
  showWords: string;
  hideWords: string;
  lettersCount: (count: number) => string;
  selectionLabel: string;
  selectionHint: string;
  anchorHint: (letter: string) => string;
  foundState: string;
  progress: (found: number, total: number) => string;
  progressAnnouncement: (found: number, total: number) => string;
  foundFeedback: (name: string) => string;
  repeatFeedback: (name: string) => string;
  missFeedback: (letters: string) => string;
  /** A straight piece of a name that does not count on its own. */
  partialFeedback: (letters: string) => string;
  /** A second tap off the start's lines; that cell became the new start. */
  offLineFeedback: (from: string, to: string) => string;
  cancelFeedback: string;
  congratulations: string;
  resultSummary: (total: number, time: string) => string;
  evidenceWikidataId: string;
  evidenceClue: string;
  loading: string;
  loadError: string;
  artifactMissing: string;
  retry: string;
  cellAria: (row: number, col: number, letter: string, isSelected: boolean, isFound: boolean, isRevealed?: boolean) => string;
}

export interface StrandsMessages {
  title: string;
  gridLabel: string;
  themeLabel: string;
  wordsHeading: string;
  wordsFound: string;
  spangramLabel: string;
  spangramFound: string;
  spangramPending: string;
  /** Compact progress-bar value for the spangram row. */
  spangramStatusFound: string;
  /** Compact progress-bar value while the spangram is still open. */
  spangramStatusPending: string;
  timerLabel: string;
  lettersCount: (count: number) => string;
  selectionLabel: string;
  selectionHint: string;
  pathHint: (letters: string) => string;
  foundState: string;
  progress: (found: number, total: number) => string;
  progressAnnouncement: (found: number, total: number, spangramFound: boolean) => string;
  /** Status after a find: name plus running word count. */
  foundFeedback: (name: string, found: number, total: number) => string;
  /** Status after finding the spangram: name plus running word count. */
  spangramFeedback: (name: string, found: number, total: number) => string;
  repeatFeedback: (name: string) => string;
  missFeedback: (letters: string) => string;
  tooShortFeedback: string;
  cancelFeedback: string;
  /** Confirms the current trail (same as Enter). */
  confirm: string;
  /** Clears the current trail (same as Escape). */
  clear: string;
  congratulations: string;
  resultSummary: (total: number, time: string) => string;
  loading: string;
  loadError: string;
  artifactMissing: string;
  /** Wrong schema_version or identity hash. */
  incompatibleVersion: string;
  /** Network failure while fetching the artifact. */
  offline: string;
  retry: string;
  cellAria: (
    row: number,
    col: number,
    letter: string,
    isSelected: boolean,
    isFound: boolean,
    isSpangram?: boolean,
  ) => string;
}

export interface Messages {
  meta: Record<SeoRouteKey, SeoMeta>;
  /** Static copy under each game page (How to play, data sources, FAQ). */
  about: GameAboutMessages;
  /** One cited revision in a "Ver fonte" panel: site, revision, place and link. */
  source: SourceMessages;
  skipLinks: Record<SkipLinkKey, string>;
  overview: {
    title: string;
    intro: string;
    modesTitle: string;
    modesBody: string;
    games: Record<SeoRouteKey, { title: string; description: string }>;
    quizTitle: string;
    quizBody: string;
    settingsBody: string;
    recordsTitle: string;
    recordsBody: string;
  };
  eyebrow: string;
  title: string;
  intro: string;
  languageLabel: string;
  languageName: string;
  homeLabel: string;
  attribution: string;
  and: string;
  loading: string;
  loadError: string;
  artifactMissing: string;
  artifactInvalid: string;
  errorDatasetIntegrity: string;
  retry: string;
  reload: string;
  empty: string;
  /** General quiz: the filter has fewer than ten eligible questions. */
  quizReplayUnavailable: string;
  /** General quiz result: exactly ten eligible questions, so Play again repeats the set. */
  quizReplayRepeats: string;
  /**
   * General quiz result: catalog absent, so the round uses the published legacy
   * session and "Play again" repeats those same questions.
   */
  quizReplayLegacyRepeats: string;
  /** Saved progress exists but does not match the current artifact or config. */
  quizResumeIncompatible: string;
  /** Saved progress is corrupt or fails schema checks. */
  quizResumeInvalid: string;
  /** localStorage is unavailable; the round continues without persistence. */
  quizStorageUnavailable: string;
  consentLabel: string;
  consentText: string;
  /** Accept button label; same visual weight as the reject button. */
  consentAccept: string;
  /** Reject button label; same visual weight as the accept button. */
  consentReject: string;
  consentPreferences: string;
  consentPrivacyLink: string;
  privacyLink: string;
  howToPlayTitle: string;
  quizHowToPlay: string[];
  gridHowToPlay: string[];
  connectionsHowToPlay: string[];
  nameGuessHowToPlay: string[];
  wordSearchHowToPlay: string[];
  mapHowToPlay: string[];
  timelineHowToPlay: string[];
  questionCounter: (current: number, total: number) => string;
  score: string;
  points: string;
  setupKicker: string;
  setupTitle: string;
  chooseDifficulty: string;
  chooseDecades: string;
  decadeHelp: string;
  decadeLabel: (decade: number) => string;
  roundRules: string;
  /** Collapsed group of the setup that holds the mode, the timer and the decades. */
  customize: string;
  /** One line under "Customize" with the current mode, timer and decades. */
  customizeSummary: (modeName: string, timerEnabled: boolean, decades: readonly number[]) => string;
  difficultyName: (playMode: PlayMode) => string;
  difficultyDescription: (playMode: PlayMode) => string;
  start: string;
  enableTimer: string;
  clue: string;
  revealClue: (cost: number) => string;
  clueRevealed: string;
  /** One line, kept after answering, when an Assisted or Standard question has no clue. */
  noClue: string;
  time: string;
  seconds: string;
  check: string;
  next: string;
  finish: string;
  correct: string;
  incorrect: string;
  timedOut: string;
  answerWas: string;
  evidence: string;
  showSource: string;
  hideSource: string;
  revision: string;
  declaredReference: string;
  resultTitle: string;
  restart: string;
  giveUp: string;
  /** Title of the give-up confirmation dialog. */
  giveUpConfirmTitle: string;
  /** Body of the give-up confirmation dialog. */
  giveUpConfirmBody: string;
  /** Confirm button inside the give-up dialog (distinct from the trigger). */
  giveUpConfirmAction: string;
  /** Title of the terminal reveal confirmation dialog (crossword). */
  revealConfirmTitle: string;
  /** Body of the terminal reveal confirmation dialog. */
  revealConfirmBody: string;
  /** Confirm button inside the reveal dialog. */
  revealConfirmAction: string;
  /** Generic cancel label for confirmation dialogs. */
  cancel: string;
  chooseAnswer: string;
  submitHint: string;
  themeLabel: string;
  themeAuto: string;
  themeLight: string;
  themeDark: string;
  themeSwitchTo: string;
  totalTime: string;
  cluesUsed: string;
  shareHints: (count: number) => string;
  correctCountLabel: string;
  share: string;
  copyResult: string;
  copiedToClipboard: string;
  shareTextLabel: string;
  /** Shown when neither the share sheet nor the clipboard took the result. */
  shareFailed: string;
  /**
   * The "this answer is wrong?" link at the end of every game and the issue it
   * opens on GitHub. The issue carries the board, never the player's play.
   */
  reportAnswer: ReportAnswerMessages;
  reviewTitle: string;
  yourAnswer: string;
  correctAnswer: string;
  noAnswer: string;
  collectionTitle: string;
  generalGameTitle: string;
  /** Description of the general quiz card while a round of it is saved in progress: where it stopped. */
  quizGeneralInProgress: (question: number, total: number) => string;
  /** Short note on the finished daily screen when a general round is in progress in this language. */
  quizDailyDoneGeneralNote: (question: number, total: number) => string;
  /** Setup notice: a round of the daily or general quiz is saved in progress in the other language. */
  quizOtherLocaleRound: (daily: boolean, question: number, total: number) => string;
  /** Link of that notice: resumes the round on the other language's page. */
  quizOtherLocaleResume: string;
  /** Short form of that notice and link for the setup's action bar; two lines at most at 360px. */
  quizOtherLocaleHint: (question: number) => string;
  /**
   * Setup notice when the other language's save no longer matches the live
   * artifact: no "Continuar" link, only the explanation.
   */
  quizOtherLocaleStale: (daily: boolean) => string;
  /** Short stale notice for the setup's action bar; two lines at most at 360px. */
  quizOtherLocaleStaleHint: string;
  /** On today's finished daily quiz: opens the general quiz setup. */
  quizPlayGeneral: string;
  /**
   * On today's finished daily quiz: opens the general setup without restoring
   * a saved general round, so the player can change mode.
   */
  quizOpenSetup: string;
  /** Above the saved result shown when the daily quiz is picked after the day was finished. */
  quizDailyDoneResult: string;
  /** Daily quiz finished today with no saved result in localStorage (e.g. from before compact saves existed). */
  quizDailyDoneBody: string;
  /** End-of-quiz reading for 0–3 correct answers out of 10 (scaled for other totals). */
  quizScoreReadingLow: string;
  /** End-of-quiz reading for 4–6 correct answers out of 10 (scaled for other totals). */
  quizScoreReadingMid: string;
  /** End-of-quiz reading for 7–9 correct answers out of 10 (scaled for other totals). */
  quizScoreReadingHigh: string;
  /** End-of-quiz reading for every answer correct. */
  quizScoreReadingPerfect: string;
  generalGameDescription: string;
  dailyGameTitle: string;
  dailyGameDescription: string;
  shareDailyHeader: (date: string, correct: number, total: number) => string;
  mediaAltClue: string;
  mediaCreator: string;
  mediaSource: string;
  mediaUnavailable: string;
  gridTitle: string;
  gridEyebrow: string;
  gridIntro: string;
  gridGuessesLeft: (count: number) => string;
  gridCorrectCount: (correct: number, total: number) => string;
  gridCellLabel: (row: number, col: number, rowLabel: string, colLabel: string, status: string) => string;
  gridCellEmpty: string;
  gridCellRevealed: (groupName: string) => string;
  gridCellSolved: (groupName: string) => string;
  gridCellFailed: (lastAttempt?: string) => string;
  gridPickerTitle: string;
  gridPickerCriteria: (row: string, col: string) => string;
  gridPickerSearchPlaceholder: string;
  gridPickerSearchLabel: string;
  gridPickerNoMatches: string;
  gridPickerResultsCount: (count: number) => string;
  gridAlreadyUsedError: string;
  gridAlreadyUsedBadge: string;
  gridTriedHereBadge: string;
  gridClosePicker: string;
  gridGameOverTitle: string;
  gridGameOverSummary: (correct: number, guesses: number) => string;
  gridHighContrastShare: string;
  gridHint: string;
  gridGuessRight: (groupName: string) => string;
  gridGuessWrong: (groupName: string) => string;
  gridGuessWrongFit: (
    groupName: string,
    rowLabel: string,
    colLabel: string,
    fit: "row" | "col" | "neither" | "unknown",
  ) => string;
  gridCatalogLimit: string;
  gridAlreadyTried: (groupName: string) => string;
  gridNoGuessSpent: string;
  gridReviewCatalogNote: string;
  gridReviewTitle: string;
  gridReviewCorrect: string;
  gridReviewWrong: string;
  gridReviewEmpty: string;
  gridSourcesSummary: (count: number) => string;
  gridSourceLocator: string;
  gridLocatorExtract: (start: number, end: number) => string;
  gridLocatorWikitext: (start: number, end: number) => string;
  gridLocatorClaim: (property: string) => string;
  gridReviewCellHeader: (row: number, col: number) => string;
  gridAcceptedAnswers: string;
  gridShareHeader: (date: string, correct: number, guesses: number) => string;
  gridAxesHeader: string;
  gridCategoryFormation: string;
  gridCategoryAgency: string;
  gridCategoryMembers: string;
  gridDailyMissing: string;
  gridCorrected: string;
  connectionsTitle: string;
  connectionsEyebrow: string;
  connectionsIntro: string;
  connectionsMistakesRemaining: (count: number) => string;
  connectionsOneAway: string;
  connectionsAlreadyGuessed: string;
  connectionsShuffle: string;
  connectionsDeselectAll: string;
  connectionsSubmit: string;
  connectionsGameOverWon: string;
  connectionsGameOverLost: string;
  connectionsResultSummaryWon: (mistakes: number) => string;
  connectionsResultSummaryLost: string;
  connectionsShareHeader: (date: string) => string;
  connectionsShareResultLine: (solved: number) => string;
  connectionsShareGuessesLine: (guesses: number, mistakes: number) => string;
  connectionsHighContrastShare: string;
  connectionsCategorySolvedAria: (difficulty: number, label: string, items: string) => string;
  connectionsBoardAria: string;
  connectionsSolvedAria: string;
  connectionsItemsAria: string;
  connectionsLevelAria: string;
  connectionsHint: string;
  connectionsWrong: string;
  connectionsSolved: (label: string) => string;
  connectionsSourceItem: (name: string, site: string) => string;
  nameGuessTitle: string;
  nameGuessEyebrow: string;
  nameGuessIntro: string;
  nameGuess: NameGuessMessages;
  wordSearchTitle: string;
  wordSearchEyebrow: string;
  wordSearchIntro: string;
  wordSearchShareHeader: (date: string, found: number, total: number, time: string) => string;
  mapEyebrow: string;
  mapTitle: string;
  mapIntro: string;
  mapShareHeader: (date: string) => string;
  nameGuessShareHeader: (date: string, score: string) => string;
  timelineTitle: string;
  timelineEyebrow: string;
  timelineIntro: string;
  codeTitle: string;
  codeEyebrow: string;
  codeIntro: string;
  codeHowToPlay: string[];
  crosswordTitle: string;
  crosswordEyebrow: string;
  crosswordIntro: string;
  crosswordHowToPlay: string[];
  strandsTitle: string;
  strandsEyebrow: string;
  strandsIntro: string;
  strandsHowToPlay: string[];
  strandsShareHeader: (date: string, found: number, total: number, time: string) => string;
  wordSearch: WordSearchMessages;
  strands: StrandsMessages;
  gameNavLabel: string;
  gameQuiz: string;
  gameGrid: string;
  gameConnections: string;
  gameNameGuess: string;
  gameWordSearch: string;
  gameMap: string;
  gameTimeline: string;
  gameCode: string;
  gameCrossword: string;
  gameStrands: string;
  /** Hidden text of the ✓ on the tab of a game finished today. */
  gameNavDoneToday: string;
  dailyNextIn: (time: string) => string;
  dailyNextReady: string;
  dailyNextReload: string;
  /** Label of the link to the next unfinished daily game; an arrow follows it. */
  dailyNextGame: (game: string) => string;
  dailyAllDone: string;
  /** Title when the last daily game of the day is finished. */
  dailySetCompleteTitle: string;
  /** Short line under the title; includes the local count of completed sets. */
  dailySetCompleteBody: (sets: number) => string;
  /** Share button on the set celebration. */
  dailySetShare: string;
  /** Header of the day summary with the set's `YYYY-MM-DD` date; no `#N`, unlike a game's share. */
  dailySetShareHeader: (date: string) => string;
  /** Label of completed sets in the overall stats tab. */
  statsDailySets: string;
  /** Shown instead of a new board when the date's board was republished after the player finished it. */
  dailyDoneTitle: string;
  dailyDoneBody: string;
  /** Shown above a daily board from an earlier day, when today's was not published yet. */
  staleDaily: (date: string) => string;
  /**
   * Archive of past days for any daily board game: list page, day pages and
   * the links that lead there. Strings that name the game take its key.
   */
  gameArchive: {
    link: string;
    kicker: string;
    title: (game: ArchiveGameKey) => string;
    intro: string;
    listLabel: string;
    empty: string;
    entry: (number: number | null, date: string) => string;
    metaTitle: (game: ArchiveGameKey) => string;
    metaDescription: (game: ArchiveGameKey) => string;
    dayTitle: (game: ArchiveGameKey, number: number | null, date: string) => string;
    dayMetaTitle: (game: ArchiveGameKey, number: number | null, date: string) => string;
    dayMetaDescription: (game: ArchiveGameKey, date: string) => string;
    dayNotice: (number: number | null, date: string) => string;
    todayNotice: (game: string) => string;
    playToday: string;
    otherDays: string;
    skipLink: string;
  };
  codeSequenceNote: string;
  codeAttemptsLeft: (remaining: number) => string;
  codeYourGuess: string;
  codePosition: string;
  codeChooseGroup: string;
  codeSubmit: string;
  codeChooseAll: string;
  codeChooseDistinct: string;
  codeAlreadyGuessed: string;
  codeAttemptFeedback: (attempt: number, exact: number, misplaced: number, remaining: number) => string;
  codeGuessSummary: (exact: number, misplaced: number) => string;
  codeHistoryHeading: string;
  codeResultWon: string;
  codeResultLost: string;
  codeSecretLabel: string;
  codeAttemptsUsed: string;
  codeAboutGroups: string;
  codeShareHeader: (date: string) => string;
  codeShareWon: (attempts: number) => string;
  codeShareLost: string;
  codeShareAttemptsLine: (attempts: number) => string;
  /** The daily artifact follows a partial publish: the day may ship without it. */
  codeArtifactMissing: string;
  crosswordBoardLabel: string;
  crosswordCluesHeading: string;
  crosswordAcross: string;
  crosswordDown: string;
  /** Clue button text: number, direction, clue and answer length. */
  crosswordClue: (number: number, direction: string, clue: string, length: number) => string;
  /** Accessible name of a square: 1-based row and column, then its clues. */
  crosswordCellLabel: (row: number, col: number, clues: string) => string;
  crosswordCheck: string;
  crosswordReveal: string;
  crosswordHint: string;
  /**
   * Verdict of a check that is not a win, with the number of squares marked
   * (wrong or empty). One short line, so the sticky bar keeps its height.
   */
  crosswordWrong: (squares: number) => string;
  crosswordResultWon: string;
  crosswordResultRevealed: string;
  crosswordSummaryWon: (checks: number) => string;
  crosswordSummaryRevealed: (correct: number, total: number) => string;
  crosswordSourceClue: string;
  crosswordArtifactMissing: string;
  /** Today was published as omitted: no board passed verification. */
  crosswordOmitted: string;
  /** Today's record says omitted without a board: generation failed. */
  crosswordUnavailable: string;
  statsTitle: string;
  statsNavLabel: string;
  statsOpenButton: string;
  statsClose: string;
  statsTabOverall: string;
  statsPlayed: string;
  statsWinRate: string;
  statsCurrentStreak: string;
  statsMaxStreak: string;
  statsGraceDayUsed: string;
  statsGraceDayHelp: string;
  statsOverallStreakHelp: string;
  statsGameStreakHelp: string;
  /** What counts as a win, per stats tab: the overall tab explains how the tabs add up. */
  statsWinRule: Record<"overall" | GameId, string>;
  statsGuessDistribution: string;
  /** Accessible name of the distribution's loss row, shown as "X". */
  statsLossRow: string;
  statsExport: string;
  statsImport: string;
  statsReset: string;
  statsConfirm: string;
  statsCancel: string;
  statsResetConfirm: string;
  statsImportError: string;
  statsImportSuccess: string;
  statsResetSuccess: string;
  /** Question of the confirmation shown after picking a stats file. */
  statsImportConfirmTitle: string;
  /** What replacing loses: day markers stay, so lost days do not count again (ADR 030). */
  statsImportConfirmWarning: string;
  /** The file's `exportedAt`, already formatted for the locale. */
  statsImportExportedAt: (date: string) => string;
  /** Shown instead of the export date for a file without `exportedAt`. */
  statsImportExportedAtUnknown: string;
  /** Caption of the table comparing local and file totals. */
  statsImportTotals: string;
  statsImportLocalColumn: string;
  statsImportFileColumn: string;
  /** Confirm button of the import confirmation. */
  statsImportConfirmAction: string;
  statsWon: string;
  statsLastPlayed: string;
  /** Last daily challenge cell when there is none. */
  statsLastPlayedNone: string;
}

export interface ReportAnswerMessages {
  link: string;
  /** Says before the click that reporting asks for a GitHub account. */
  notice: string;
  gameName: (game: SeoRouteKey) => string;
  title: (game: SeoRouteKey, date: string) => string;
  intro: string;
  game: string;
  date: string;
  locale: string;
  sources: string;
  noSources: string;
  moreSources: (count: number) => string;
  prompt: string;
}

const gameNames = {
  "pt-BR": {
    quiz: "Quiz",
    grid: "Grade",
    connections: "Conexões",
    nameGuess: "Adivinhe o nome",
    wordSearch: "Caça-palavras",
    map: "Mapa",
    timeline: "Linha do Tempo",
    code: "Código",
    crossword: "Cruzadinha",
    strands: "Palavras conectadas",
  },
  en: {
    quiz: "Quiz",
    grid: "Grid",
    connections: "Connections",
    nameGuess: "Name Guess",
    wordSearch: "Word search",
    map: "Map",
    timeline: "Timeline",
    code: "Code",
    crossword: "Crossword",
    strands: "Strands",
  },
} as const;

function reportGameName(locale: Locale, game: SeoRouteKey): string {
  return gameNames[locale][game === "mapPilot" ? "map" : game];
}

const ARCHIVE_LIST_TITLE_PT: Record<ArchiveGameKey, string> = {
  grid: "Arquivo da Grade de grupos de K-pop",
  connections: "Arquivo das Conexões de K-pop",
  nameGuess: "Arquivo de Adivinhe o nome de K-pop",
  wordSearch: "Arquivo do Caça-palavras de K-pop",
  timeline: "Arquivo da Linha do Tempo de K-pop",
  strands: "Arquivo das Palavras conectadas de K-pop",
  crossword: "Arquivo da Cruzadinha de K-pop",
  code: "Arquivo do Código de K-pop",
};

const ARCHIVE_LIST_TITLE_EN: Record<ArchiveGameKey, string> = {
  grid: "K-pop Group Grid archive",
  connections: "K-pop Connections archive",
  nameGuess: "K-pop Name Guess archive",
  wordSearch: "K-pop Word Search archive",
  timeline: "K-pop Timeline archive",
  strands: "K-pop Strands archive",
  crossword: "K-pop Crossword archive",
  code: "K-pop Code archive",
};

const ARCHIVE_DAY_NAME_PT: Record<ArchiveGameKey, string> = {
  grid: "Grade de grupos",
  connections: "Conexões",
  nameGuess: "Adivinhe o nome",
  wordSearch: "Caça-palavras",
  timeline: "Linha do Tempo",
  strands: "Palavras conectadas",
  crossword: "Cruzadinha",
  code: "Código",
};

const ARCHIVE_DAY_NAME_EN: Record<ArchiveGameKey, string> = {
  grid: "Group Grid",
  connections: "Connections",
  nameGuess: "Name Guess",
  wordSearch: "Word Search",
  timeline: "Timeline",
  strands: "Strands",
  crossword: "Crossword",
  code: "Code",
};

const ARCHIVE_OF_PT: Record<ArchiveGameKey, string> = {
  grid: "da Grade de grupos",
  connections: "das Conexões",
  nameGuess: "de Adivinhe o nome",
  wordSearch: "do Caça-palavras",
  timeline: "da Linha do Tempo",
  strands: "das Palavras conectadas",
  crossword: "da Cruzadinha",
  code: "do Código",
};

const catalogs: Record<Locale, Messages> = {
  "pt-BR": {
    meta: {
      quiz: {
        title: "Quiz de K-pop online grátis em português",
        description: "Jogue um quiz de K-pop online grátis em português: 10 perguntas com fontes, desafio diário e outros jogos. Sem cadastro.",
      },
      grid: {
        title: "K-pop Grid: grade diária 3x3 de K-pop",
        description: "Jogue o K-pop Grid: complete a grade 3x3 com grupos por agência, década de formação e número de integrantes. 9 palpites por dia.",
      },
      connections: {
        title: "Conexões de K-pop: jogo diário de 4 grupos",
        description: "Jogue Conexões de K-pop: separe 16 grupos em 4 categorias por agência, década de formação ou número de integrantes. Até 4 erros.",
      },
      nameGuess: {
        title: "Wordle de K-pop: adivinhe o idol ou grupo",
        description: "Jogo diário de Wordle de K-pop: adivinhe o idol ou grupo em 6 palpites, com pistas coloridas e fontes de cada artista. Grátis e sem cadastro.",
      },
      wordSearch: {
        title: "Caça-palavras de K-pop online grátis",
        description: "Jogue caça-palavras de K-pop online: encontre nomes de grupos e integrantes na horizontal, vertical e diagonal. Confira as fontes de cada nome.",
      },
      mapPilot: {
        title: "BLACKPINK: quiz de mapa da turnê DEADLINE",
        description: "Teste seus conhecimentos sobre a turnê DEADLINE de BLACKPINK. Localize no mapa os países de 10 datas e confira a agenda oficial em cada resposta.",
      },
      timeline: {
        title: "Linha do tempo do K-pop: jogo de datas",
        description: "Coloque 5 acontecimentos do K-pop em ordem cronológica no desafio diário: formação de grupos, nascimento de artistas e lançamento de álbuns, EPs e singles.",
      },
      code: {
        title: "Código de grupos de K-pop: jogo de lógica",
        description: "Descubra a sequência de 4 grupos de K-pop do dia em até 10 tentativas, com contagens de exatos e deslocados e fontes no Wikidata. Grátis.",
      },
      crossword: {
        title: "Cruzadinha de K-pop: grupos com pistas e fontes",
        description: "Jogue uma cruzadinha de K-pop: descubra grupos por pistas de formação, gravadora e integrantes. Cada pista cita uma revisão da Wikipédia.",
      },
      strands: {
        title: "Palavras conectadas de K-pop: tema e spangram",
        description: "Ligue letras vizinhas e ache as palavras do tema e a palavra-chave do tema na grade do dia. Cada nome cita uma revisão da Wikipédia ou do Wikidata.",
      },
    },
    about: gameAbout["pt-BR"],
    source: sourceCopy["pt-BR"],
    skipLinks: {
      quiz: "Pular para o quiz",
      grid: "Pular para a grade",
      connections: "Pular para o jogo",
      nameGuess: "Pular para o jogo",
      wordSearch: "Pular para o caça-palavras",
      mapPilot: "Pular para o jogo de mapa",
      timeline: "Pular para a linha do tempo",
      code: "Pular para o jogo de código",
      crossword: "Pular para a cruzadinha",
      strands: "Pular para as palavras conectadas",
      privacy: "Pular para a política de privacidade",
      notFound: "Pular para o conteúdo",
    },
    overview: {
      title: "Jogos de K-pop para testar seus conhecimentos",
      intro:
        "Jogue grátis no navegador, em português ou inglês, sem cadastro. Escolha perguntas de múltipla escolha, desafios de palavras, uma grade de grupos ou jogos de datas e lugares.",
      modesTitle: "Escolha seu jogo de K-pop",
      modesBody: "Cada jogo tem regras próprias. Veja qual desafio você quer jogar:",
      games: {
        quiz: { title: "Quiz de K-pop", description: "Responda 10 perguntas de múltipla escolha sobre grupos, integrantes e datas, com a fonte de cada resposta." },
        grid: { title: "Grade de grupos de K-pop", description: "Encontre grupos que atendam às regras de cada linha e coluna, como agência, década de formação e número de integrantes. São 9 casas e 9 palpites." },
        connections: { title: "Conexões de K-pop", description: "Separe 16 nomes em 4 categorias de 4. Descubra o que os nomes têm em comum antes de cometer 4 erros." },
        nameGuess: { title: "Adivinhe o nome de K-pop", description: "Descubra o artista ou grupo do dia em até 6 palpites. As cores indicam quais letras estão no nome e na posição certa." },
        wordSearch: { title: "Caça-palavras de K-pop", description: "Procure nomes de K-pop na horizontal, vertical ou diagonal. Se precisar de ajuda, revele a lista de palavras." },
        mapPilot: { title: "Mapa da turnê BLACKPINK", description: "Encontre os países de 10 datas da turnê DEADLINE no mapa. Confira a agenda oficial nas fontes de cada resposta." },
        timeline: { title: "Linha do tempo do K-pop", description: "Coloque acontecimentos do K-pop em ordem cronológica. Depois de conferir a ordem, veja as datas e fontes dos fatos." },
        code: { title: "Código de grupos de K-pop", description: "Descubra uma sequência de 4 grupos entre 6 símbolos do catálogo em até 10 tentativas, com contagens de posições exatas e deslocadas." },
        crossword: { title: "Cruzadinha de K-pop", description: "Preencha a grade com nomes de grupos a partir de pistas sobre formação, gravadora e integrantes. Cada pista tem fonte na Wikipédia." },
        strands: { title: "Palavras conectadas de K-pop", description: "Ligue letras vizinhas e ache as palavras do tema e a palavra-chave do tema. Toda letra da grade entra em alguma palavra." },
      },
      quizTitle: "Como funciona o quiz de 10 perguntas",
      quizBody: "Escolha uma alternativa por pergunta e confirme a resposta. Após responder, confira a explicação e a fonte, mesmo quando errar. Ao terminar, veja sua pontuação e revise as respostas.",
      settingsBody: "No Quiz geral, você pode filtrar pela década de formação dos grupos. O Quiz do dia oferece as perguntas da rodada diária. Escolha Assistido para receber pistas, Padrão para abrir pistas com custo em pontos ou Especialista para jogar sem pistas. O cronômetro opcional dá 20 segundos por pergunta.",
      recordsTitle: "Fontes e progresso no navegador",
      recordsBody: "As perguntas do quiz apontam para revisões da Wikipedia ou do Wikidata, com o local do fato na fonte. O jogo de mapa usa a agenda oficial da turnê BLACKPINK e referências do MusicBrainz. As estatísticas e preferências ficam salvas neste navegador; limpar seus dados locais apaga esses registros.",
    },
    eyebrow: "10 perguntas · múltipla escolha",
    title: "Quiz de K-pop online grátis em português",
    intro: "Teste o que você sabe sobre grupos, integrantes e datas. Responda 10 perguntas sem cadastro e confira a fonte de cada resposta.",
    languageLabel: "Idioma",
    languageName: "English",
    homeLabel: "K-pop Quiz, página inicial",
    attribution: "Dados",
    and: "e",
    loading: "Carregando o jogo...",
    loadError: "Não foi possível carregar o jogo.",
    artifactMissing: "Este jogo ainda não está disponível em português.",
    artifactInvalid: "Não foi possível ler os dados deste jogo.",
    errorDatasetIntegrity: "Não foi possível ler os dados deste jogo.",
    retry: "Tentar novamente",
    reload: "Tentar novamente",
    empty: "Este quiz ainda não tem perguntas.",
    quizReplayUnavailable: "Não há perguntas suficientes para esta combinação de idioma, modo e filtros.",
    quizReplayRepeats: "Só há dez perguntas com estas opções. Jogar novamente repete as perguntas desta rodada.",
    quizReplayLegacyRepeats: "Jogar novamente repete as perguntas desta rodada.",
    quizResumeIncompatible: "Não foi possível retomar a partida salva: ela não combina com os dados atuais. Comece uma nova.",
    quizResumeInvalid: "O progresso salvo está inválido e foi descartado. Comece uma nova partida.",
    quizStorageUnavailable: "O armazenamento local está indisponível; o progresso desta partida não será guardado.",
    consentLabel: "Preferências de privacidade",
    consentText: "Podemos usar cookies do Google para contar quantas pessoas jogam? O jogo funciona igual se você recusar.",
    consentAccept: "Pode usar",
    consentReject: "Não",
    consentPreferences: "Preferências de privacidade",
    consentPrivacyLink: "Política de privacidade",
    privacyLink: "Privacidade",
    howToPlayTitle: "Como jogar",
    quizHowToPlay: [
      "Comece pelo Quiz do dia ou escolha o Quiz geral. Em Personalizar, escolha o modo. No Assistido aparecem pistas. No Padrão, abrir uma pista custa alguns pontos. No Especialista não há pistas.",
      "Se quiser, filtre pela década de formação dos grupos e limite cada pergunta a 20 segundos.",
      "Responda 10 perguntas de múltipla escolha. Cada acerto soma pontos.",
      "Depois de cada resposta, você vê a resposta correta e a fonte.",
    ],
    gridHowToPlay: [
      "Cada casa cruza o critério da linha com o da coluna, como agência, década de formação ou número de integrantes.",
      "Escolha uma casa e busque um grupo que atenda aos dois critérios.",
      "Você tem 9 palpites para as 9 casas. Palpite errado também conta.",
      "Cada grupo vale para uma casa só. Depois de acertar com um grupo, você não pode usá-lo de novo.",
    ],
    connectionsHowToPlay: [
      "Os 16 grupos de K-pop formam 4 categorias de 4, como gravadora, década de formação ou número de integrantes.",
      "Selecione 4 nomes e envie. Se todos forem da mesma categoria, ela sai do tabuleiro.",
      "Você pode errar 4 vezes. Quando 3 dos 4 nomes são da mesma categoria, o jogo avisa.",
      "A cor mostra a dificuldade da categoria: amarelo é a mais fácil e roxo, a mais difícil.",
    ],
    nameGuessHowToPlay: [
      "Descubra o nome de um artista ou grupo de K-pop em até 6 palpites.",
      "O palpite precisa ter o número de letras do nome e estar na lista de nomes aceitos. Espaços e símbolos não contam.",
      "Verde: letra certa na posição certa. Amarelo: a letra está no nome, em outra posição. Cinza: a letra não está no nome.",
      "Com as cores de alto contraste ativadas, azul substitui o verde e laranja substitui o amarelo.",
    ],
    wordSearchHowToPlay: [
      "Os nomes do tema estão escondidos na grade em linha reta: na horizontal, na vertical ou na diagonal, inclusive de trás para frente.",
      "Selecione a primeira e a última letra de um nome, ou arraste de uma ponta à outra. Para cancelar, toque de novo na primeira letra ou aperte Esc.",
      "No teclado, mova com as setas e marque o início e o fim com Enter ou espaço.",
      "A lista mostra quantas letras tem cada nome. Se travar, use \"Mostrar palavras\". No fim, \"Ver fonte\" lista a revisão da Wikipédia ou do Wikidata que confirma cada nome.",
    ],
    mapHowToPlay: [
      "Leia a data da turnê, selecione o país destacado no mapa ou o nome dele na lista e toque em \"Responder\". Em telas largas, a lista fica ao lado do mapa. Em telas menores, os países ficam num seletor na barra de baixo, e um toque no mapa aproxima a região. No mapa aproximado, cada país da rodada tem um alvo redondo, com anel nos pequenos, como Singapura.",
      "No teclado, use Tab para chegar a um país, Enter para selecionar e \"Responder\" para enviar.",
      "Depois da resposta, a barra na parte de baixo da tela mostra o país correto e os links da agenda oficial e do MusicBrainz. Aperte Enter ou \"Próxima data\" para seguir. Na última pergunta, o botão vira \"Ver resultado\".",
      "No fim, \"Ver fonte\" lista as datas da rodada com a sua resposta e as fontes de cada uma. Uma data na agenda não confirma que o show aconteceu.",
    ],
    timelineHowToPlay: [
      "Arraste ou use os botões ↑ e ↓ para organizar os acontecimentos na ordem cronológica correta.",
      "Clique em 'Verificar ordem' para registrar seu palpite do dia.",
      "Descubra as datas exatas e acesse as fontes consultadas de cada fato.",
    ],
    codeHowToPlay: [
      "O código do dia é uma sequência de 4 grupos distintos, escolhidos entre os 6 símbolos do tabuleiro. Escolha um grupo para cada posição e envie o palpite.",
      "Você tem 10 tentativas. Depois de cada uma, o jogo mostra quantos grupos estão na posição exata e quantos pertencem ao código, mas estão em outra posição. Os números não indicam quais posições você acertou. Repetir um palpite já enviado não gasta tentativa.",
      "Clique ou toque na opção de uma posição para trocar o grupo. No teclado, use as setas. O resultado do fim mostra o código e as fontes de cada grupo.",
    ],
    crosswordHowToPlay: [
      "Toque ou clique em uma pista para escolher a palavra e escreva o nome do grupo. Num cruzamento, toque ou clique de novo no quadrado para trocar entre horizontal e vertical. Deixe de fora espaços, pontuação e acentos e mantenha os números.",
      "No teclado, as setas levam ao próximo quadrado na direção da seta e Tab passa ao quadrado seguinte, linha por linha. Uma letra num cruzamento vale para as duas palavras.",
      "Verifique as respostas quantas vezes quiser. Cada verificação marca os quadrados errados ou vazios. Para parar, toque em Revelar respostas e veja os nomes e as fontes de cada pista.",
    ],
    strandsHowToPlay: [
      "O tema do dia aparece no topo. Ligue letras vizinhas (incluindo as diagonais) para formar as palavras do tema. Cada célula entra em no máximo uma palavra, e todas as letras da grade fazem parte da solução.",
      "Arraste para traçar a trilha e solte para confirmar. No toque célula a célula, use Confirmar ou Enter para validar e Limpar ou Esc para descartar. No teclado, mova com as setas e estenda com Espaço.",
      "A palavra-chave do tema liga dois lados opostos da grade e resume o tema. O progresso mostra quantas palavras você achou e se a palavra-chave do tema já saiu. No fim, Ver fonte lista a revisão que confirma cada nome.",
    ],
    questionCounter: (current, total) => `Pergunta ${current} de ${total}`,
    score: "Pontos",
    points: "pontos",
    setupKicker: "Antes de começar",
    setupTitle: "Monte sua partida",
    chooseDifficulty: "Escolha o modo",
    chooseDecades: "Filtrar por década de formação",
    decadeHelp: "Sem nenhuma década marcada, o quiz usa todas.",
    decadeLabel: (decade) => `Anos ${decade}`,
    roundRules: "10 perguntas de múltipla escolha. Depois de cada resposta, você vê a fonte.",
    customize: "Personalizar",
    customizeSummary: (modeName, timerEnabled, decades) => [
      `Modo ${modeName}`,
      timerEnabled ? "20 segundos por pergunta" : "sem limite de tempo",
      ...(decades.length ? [`anos ${decades.join(", ")}`] : []),
    ].join(" · "),
    difficultyName: (difficulty) => ({ assisted: "Assistido", standard: "Padrão", expert: "Especialista" })[difficulty],
    difficultyDescription: (difficulty) => ({
      assisted: "Mostra uma pista sempre que ela não entrega a resposta.",
      standard: "Começa sem pista. Abrir uma custa alguns pontos.",
      expert: "Sem pistas. Cada acerto vale mais pontos.",
    })[difficulty],
    start: "Começar partida",
    enableTimer: "Limitar cada pergunta a 20 segundos",
    clue: "Pista",
    revealClue: (cost) => `Ver pista (-${cost} pontos)`,
    clueRevealed: "Pista aberta",
    noClue: "Sem pista nesta pergunta.",
    time: "Tempo",
    seconds: "s",
    check: "Responder",
    next: "Próxima pergunta",
    finish: "Ver resultado",
    correct: "Você acertou.",
    incorrect: "Não foi dessa vez.",
    timedOut: "Acabou o tempo.",
    answerWas: "Resposta correta",
    evidence: "Fonte da resposta",
    showSource: "Ver fonte",
    hideSource: "Ocultar fonte",
    revision: "revisão",
    declaredReference: "Referência citada",
    resultTitle: "Fim da partida",
    restart: "Jogar novamente",
    giveUp: "Desistir",
    giveUpConfirmTitle: "Desistir da partida?",
    giveUpConfirmBody: "Você perde o progresso desta partida.",
    giveUpConfirmAction: "Sim, desistir",
    revealConfirmTitle: "Revelar as respostas?",
    revealConfirmBody: "Você encerra a partida e vê todas as respostas.",
    revealConfirmAction: "Sim, revelar",
    cancel: "Cancelar",
    chooseAnswer: "Escolha uma resposta para continuar.",
    submitHint: "Escolha uma alternativa e confirme em Responder.",
    themeLabel: "Tema",
    themeAuto: "Tema do sistema",
    themeLight: "Tema claro",
    themeDark: "Tema escuro",
    themeSwitchTo: "Alternar para",
    totalTime: "Tempo total",
    cluesUsed: "Pistas usadas",
    shareHints: (count) => (count === 1 ? "1 pista" : `${count} pistas`),
    correctCountLabel: "Acertos",
    share: "Compartilhar resultado",
    copyResult: "Copiar resultado",
    copiedToClipboard: "Resultado copiado.",
    shareTextLabel: "Texto do resultado",
    shareFailed: "Não deu para copiar. Selecione o texto abaixo e copie.",
    reportAnswer: {
      link: "Esta resposta está errada?",
      notice: "O relato abre no GitHub e pede uma conta lá.",
      gameName: (game) => reportGameName("pt-BR", game),
      title: (game, date) => `Resposta errada: ${reportGameName("pt-BR", game)} · ${date}`,
      intro: "Relato de resposta errada no K-pop Quiz.",
      game: "Jogo",
      date: "Data de referência",
      locale: "Idioma",
      sources: "Revisões da fonte",
      noSources: "nenhuma no resultado",
      moreSources: (count) => `e mais ${count}`,
      prompt: "### O que está errado?\n\nDiga qual resposta parece errada e, se puder, onde está a informação certa.",
    },
    reviewTitle: "Suas respostas",
    yourAnswer: "Sua resposta",
    correctAnswer: "Resposta correta",
    noAnswer: "Sem resposta",
    collectionTitle: "Escolha o jogo",
    generalGameTitle: "Quiz geral",
    quizGeneralInProgress: (question, total) => `Você parou na pergunta ${question} de ${total}. Escolha para continuar.`,
    quizDailyDoneGeneralNote: (question, total) => `Quiz geral na pergunta ${question} de ${total}.`,
    quizOtherLocaleRound: (daily, question, total) =>
      `Você tem ${daily ? "um Quiz do dia" : "um Quiz geral"} em andamento em inglês, na pergunta ${question} de ${total}. Começar uma partida aqui não apaga a outra.`,
    quizOtherLocaleResume: "Continuar em inglês",
    quizOtherLocaleHint: (question) => `Partida em inglês na pergunta ${question} · Continuar em inglês`,
    quizOtherLocaleStale: (daily) =>
      `Você tem ${daily ? "um Quiz do dia" : "um Quiz geral"} em andamento em inglês que já não pode continuar com os dados atuais.`,
    quizOtherLocaleStaleHint: "Partida em inglês já não pode continuar",
    quizPlayGeneral: "Jogar o Quiz geral",
    quizOpenSetup: "Montar partida",
    quizDailyDoneResult: "Você já concluiu o Quiz do dia de hoje. Este é o resultado salvo, e ele conta uma vez nas estatísticas.",
    quizDailyDoneBody: "Você já concluiu o Quiz do dia de hoje, e a partida conta uma vez nas estatísticas. O resultado detalhado não ficou salvo aqui.",
    quizScoreReadingLow: "Começo difícil",
    quizScoreReadingMid: "Perto da metade",
    quizScoreReadingHigh: "Muito bem",
    quizScoreReadingPerfect: "Gabaritou",
    generalGameDescription: "Perguntas sobre história, lançamentos e integrantes.",
    dailyGameTitle: "Quiz do dia",
    dailyGameDescription: "As perguntas de hoje, com resultado para compartilhar.",
    shareDailyHeader: (date, correct, total) => `${dailyShareHeader("quiz", gameNames["pt-BR"].quiz, date)}\n${correct}/${total}`,
    mediaAltClue: "Foto usada como pista desta pergunta",
    mediaCreator: "Foto:",
    mediaSource: "Fonte da imagem",
    mediaUnavailable: "Imagem indisponível",
    gridTitle: "Grade de grupos de K-pop",
    gridEyebrow: "9 casas · 9 palpites",
    gridIntro: "Em cada casa, escolha um grupo que atenda ao critério da linha e ao da coluna.",
    gridGuessesLeft: (count) => (count === 1 ? "1 palpite restante" : `${count} palpites restantes`),
    gridCorrectCount: (correct, total) => `${correct} de ${total} casas certas`,
    gridCellLabel: (row, col, rowLabel, colLabel, status) => `Linha ${row + 1}, ${rowLabel}. Coluna ${col + 1}, ${colLabel}. ${status}`,
    gridCellEmpty: "Vazia. Escolha um grupo",
    gridCellRevealed: (groupName) => `Revelada: ${groupName}`,
    gridCellSolved: (groupName) => `Certa: ${groupName}`,
    gridCellFailed: (lastAttempt) => (lastAttempt ? `Não aceita: você tentou ${lastAttempt}` : "Não aceita"),
    gridPickerTitle: "Escolha um grupo",
    gridPickerCriteria: (row, col) => `${row} e ${col}`,
    gridPickerSearchPlaceholder: "Buscar grupo...",
    gridPickerSearchLabel: "Buscar grupo pelo nome",
    gridPickerNoMatches: "Nenhum grupo encontrado.",
    gridPickerResultsCount: (count) => (count === 1 ? "1 grupo encontrado" : `${count} grupos encontrados`),
    gridAlreadyUsedError: "este grupo já está em outra casa.",
    gridAlreadyUsedBadge: "Usado em outra casa",
    gridTriedHereBadge: "Já tentado aqui",
    gridClosePicker: "Fechar",
    gridGameOverTitle: "Fim da partida",
    gridGameOverSummary: (correct, guesses) => `${correct} de 9 casas certas com ${guesses} palpites`,
    gridHighContrastShare: "Versão sem cores (alto contraste)",
    gridHint: "Escolha uma casa e um grupo para ela.",
    gridGuessRight: (groupName) => `Certa: ${groupName}.`,
    gridGuessWrong: (groupName) => `Não aceita: ${groupName}.`,
    gridGuessWrongFit: (groupName, rowLabel, colLabel, fit) => {
      if (fit === "row") {
        return `Não aceita: ${groupName}. Cumpre “${rowLabel}”, mas não “${colLabel}”.`;
      }
      if (fit === "col") {
        return `Não aceita: ${groupName}. Cumpre “${colLabel}”, mas não “${rowLabel}”.`;
      }
      if (fit === "neither") {
        return `Não aceita: ${groupName}. Não cumpre “${rowLabel}” nem “${colLabel}”.`;
      }
      return `Não aceita: ${groupName}.`;
    },
    gridCatalogLimit: "Sem fonte registrada aqui. Veja a FAQ.",
    gridAlreadyTried: (groupName) => `Já tentado aqui: ${groupName}.`,
    gridNoGuessSpent: "Nenhum palpite gasto.",
    gridReviewCatalogNote: "A lista mostra só o que o catálogo comprova com fonte. Um grupo real pode ficar de fora quando falta prova de uma das regras.",
    gridReviewTitle: "Respostas e fontes",
    gridReviewCorrect: "Certa",
    gridReviewWrong: "Não aceita",
    gridReviewEmpty: "Vazia",
    gridSourcesSummary: (count) => (count === 1 ? "1 fonte" : `${count} fontes`),
    gridSourceLocator: "Local na fonte:",
    gridLocatorExtract: (start, end) => `caracteres ${start} a ${end} do resumo`,
    gridLocatorWikitext: (start, end) => `caracteres ${start} a ${end} do código da página`,
    gridLocatorClaim: (property) => `declaração ${property} e sua referência`,
    gridReviewCellHeader: (row, col) => `Linha ${row + 1}, coluna ${col + 1}`,
    gridAcceptedAnswers: "Respostas aceitas:",
    gridShareHeader: (date, correct, guesses) => `${dailyShareHeader("grid", gameNames["pt-BR"].grid, date)}\n${correct}/9 acertos (${guesses} palpites)`,
    gridAxesHeader: "Critérios",
    gridCategoryFormation: "Formação",
    gridCategoryAgency: "Agência",
    gridCategoryMembers: "Integrantes",
    gridCorrected: "Este desafio foi corrigido. O progresso da versão anterior não pode ser retomado. Os novos palpites são salvos nesta versão corrigida.",
    gridDailyMissing: "A grade de hoje não pôde ser gerada ou está temporariamente indisponível.",
    connectionsTitle: "Conexões de K-pop",
    connectionsEyebrow: "4 categorias · 16 grupos de K\u2011pop",
    connectionsIntro: "Separe os 16 grupos de K\u2011pop em 4 categorias de 4. Você pode errar 4 vezes.",
    connectionsMistakesRemaining: (count) => (count === 1 ? "1 erro restante" : `${count} erros restantes`),
    connectionsOneAway: "Quase. 3 desses nomes são da mesma categoria.",
    connectionsAlreadyGuessed: "Você já tentou essa combinação.",
    connectionsShuffle: "Embaralhar",
    connectionsDeselectAll: "Limpar seleção",
    connectionsSubmit: "Enviar",
    connectionsGameOverWon: "Você venceu",
    connectionsGameOverLost: "Fim da partida",
    connectionsResultSummaryWon: (mistakes) =>
      mistakes === 0 ? "Você não errou nenhuma vez." : `Você errou ${mistakes} ${mistakes === 1 ? "vez" : "vezes"}.`,
    connectionsResultSummaryLost: "Você usou os 4 erros permitidos.",
    connectionsShareHeader: (date) => `${dailyShareHeader("connections", gameNames["pt-BR"].connections, date)}`,
    connectionsShareResultLine: (solved) => `Resultado: ${solved}/4 categorias`,
    connectionsShareGuessesLine: (guesses, mistakes) =>
      `Palpites: ${guesses} (${mistakes} ${mistakes === 1 ? "erro" : "erros"})`,
    connectionsHighContrastShare: "Versão sem cores (alto contraste)",
    connectionsCategorySolvedAria: (difficulty, label, items) => `Nível ${difficulty}: ${label}. Nomes: ${items}.`,
    connectionsBoardAria: "Tabuleiro do Conexões",
    connectionsSolvedAria: "Categorias encontradas",
    connectionsItemsAria: "Nomes para separar",
    connectionsLevelAria: "Nível",
    connectionsHint: "Escolha 4 nomes com algo em comum e envie.",
    connectionsWrong: "Errou. Esses 4 nomes não formam uma categoria.",
    connectionsSolved: (label) => `Categoria encontrada: ${label}.`,
    connectionsSourceItem: (name, site) => `${name}, ${site}.`,
    nameGuessTitle: "Adivinhe o nome de K-pop",
    nameGuessEyebrow: "6 palpites · 1 nome por dia",
    nameGuessIntro: "Descubra o artista ou grupo de K\u2011pop do dia. A cada palpite, as cores mostram quais letras estão certas.",
    nameGuess: {
      title: "Adivinhe o nome",
      subtitle: "Nome do dia",
      attemptsLeft: "Palpites restantes",
      enter: "ENVIAR",
      backspace: "APAGAR",
      notEnoughLetters: "Preencha todas as letras.",
      tooManyLetters: (length) => `O nome de hoje tem ${length} letras.`,
      notInWordList: "Esse nome não está na lista de palpites aceitos.",
      alreadyGuessed: "Você já tentou essa palavra.",
      wonTitle: "Você acertou!",
      lostTitle: "Não foi dessa vez",
      targetWas: "A resposta era",
      copied: "Resultado copiado.",
      shareFailed: "Não deu para copiar. Selecione o texto abaixo e copie.",
      shareTextLabel: "Texto do resultado",
      highContrast: "Cores de alto contraste",
      showSource: "Ver fonte",
      hideSource: "Ocultar fonte",
      debutYear: "Estreia",
      agency: "Agência",
      members: "Integrantes",
      loading: "Carregando o jogo de hoje...",
      loadError: "Não foi possível carregar o jogo.",
      artifactMissing: "O jogo de hoje ainda não foi publicado.",
      retry: "Tentar novamente",
      boardAria: "Palpites",
      rowAria: (row) => `Palpite ${row}`,
      emptyTile: (pos) => `Posição ${pos}: vazia`,
      activeTile: (pos, letter) => `Posição ${pos}: letra ${letter}`,
      correctTile: (pos, letter) => `Posição ${pos}: letra ${letter}, posição certa`,
      presentTile: (pos, letter) => `Posição ${pos}: letra ${letter}, está em outra posição`,
      absentTile: (pos, letter) => `Posição ${pos}: letra ${letter}, não está no nome`,
      keyboardAria: "Teclado",
    },
    wordSearchTitle: "Caça-palavras de K-pop",
    wordSearchEyebrow: "1 tema por dia · 8 direções",
    wordSearchIntro: "Encontre os nomes do tema escondidos na grade, em qualquer direção.",
    wordSearchShareHeader: (date, found, total, time) =>
      `${dailyShareHeader("wordSearch", gameNames["pt-BR"].wordSearch, date)}\n${found}/${total} (${time})`,
    mapEyebrow: "10 datas por rodada · turnê DEADLINE",
    mapTitle: "Quiz de mapa de K-pop: BLACKPINK",
    mapIntro: "Para cada data da turnê, escolha no mapa o país que a agenda oficial listou.",
    mapShareHeader: (date) => `${dailyShareHeader("mapPilot", gameNames["pt-BR"].map, date)}`,
    nameGuessShareHeader: (date, score) => `${dailyShareHeader("nameGuess", gameNames["pt-BR"].nameGuess, date)}\n${score}`,
    codeTitle: "Código de grupos de K-pop",
    codeEyebrow: "10 tentativas · 4 posições",
    codeIntro: "Descubra quatro grupos diferentes do catálogo na ordem secreta do dia.",
    codeSequenceNote: "A sequência é a mesma em todas as partidas do dia.",
    codeAttemptsLeft: (remaining) => remaining === 1 ? "Tentativa restante" : "Tentativas restantes",
    codeYourGuess: "Seu palpite",
    codePosition: "Posição",
    codeChooseGroup: "Escolha um grupo",
    codeSubmit: "Enviar palpite",
    codeChooseAll: "Escolha os quatro grupos. Nenhuma tentativa usada.",
    codeChooseDistinct: "Escolha quatro grupos diferentes. Nenhuma tentativa usada.",
    codeAlreadyGuessed: "Você já tentou esse palpite. Nenhuma tentativa usada.",
    codeAttemptFeedback: (attempt, exact, misplaced, remaining) =>
      `Tentativa ${attempt}: ${exact} ${exact === 1 ? "exato" : "exatos"}, ${misplaced} ${misplaced === 1 ? "deslocado" : "deslocados"}. ${remaining} ${remaining === 1 ? "tentativa restante" : "tentativas restantes"}.`,
    codeGuessSummary: (exact, misplaced) => `${exact} ${exact === 1 ? "exato" : "exatos"} · ${misplaced} ${misplaced === 1 ? "deslocado" : "deslocados"}`,
    codeHistoryHeading: "Histórico de palpites",
    codeResultWon: "Código descoberto!",
    codeResultLost: "Tentativas esgotadas",
    codeSecretLabel: "Sequência secreta",
    codeAttemptsUsed: "Tentativas usadas",
    codeAboutGroups: "Sobre os grupos",
    codeShareHeader: (date) => `${dailyShareHeader("code", gameNames["pt-BR"].code, date)}`,
    codeShareWon: (attempts) => `Código descoberto em ${attempts} ${attempts === 1 ? "tentativa" : "tentativas"}.`,
    codeShareLost: "Código não descoberto nas 10 tentativas.",
    codeShareAttemptsLine: (attempts) => `${attempts === 1 ? "Tentativa" : "Tentativas"}: ${attempts}`,
    codeArtifactMissing: "O código de hoje ainda não foi publicado. Tente mais tarde.",
    crosswordTitle: "Cruzadinha de K-pop",
    crosswordEyebrow: "1 grade por dia · pistas com fonte",
    crosswordIntro: "Use as pistas para escrever os nomes dos grupos na grade.",
    crosswordBoardLabel: "Grade da cruzadinha",
    crosswordCluesHeading: "Pistas",
    crosswordAcross: "Horizontal",
    crosswordDown: "Vertical",
    crosswordClue: (number, direction, clue, length) => `${number} ${direction}: ${clue} (${length})`,
    crosswordCellLabel: (row, col, clues) => `Linha ${row}, coluna ${col}. ${clues}`,
    crosswordCheck: "Verificar respostas",
    crosswordReveal: "Revelar respostas",
    crosswordHint: "Escolha uma pista e digite o nome.",
    crosswordWrong: (squares) => (squares === 1 ? "1 quadrado a corrigir." : `${squares} quadrados a corrigir.`),
    crosswordResultWon: "Cruzadinha concluída!",
    crosswordResultRevealed: "Respostas reveladas",
    crosswordSummaryWon: (checks) =>
      checks === 1 ? "Resolvida na primeira verificação." : `Resolvida em ${checks} verificações.`,
    crosswordSummaryRevealed: (correct, total) => `${correct} de ${total} palavras certas antes de encerrar.`,
    crosswordSourceClue: "Pista:",
    crosswordArtifactMissing: "A cruzadinha de hoje ainda não foi publicada. Tente mais tarde.",
    crosswordOmitted: "Não há cruzadinha hoje: nenhuma grade passou na verificação das pistas. Volte amanhã.",
    crosswordUnavailable: "A cruzadinha de hoje está indisponível: não foi possível gerá-la. Volte amanhã.",
    timelineTitle: "Linha do Tempo do K-pop",
    timelineEyebrow: "Desafio diário",
    timelineIntro: "Ordene os acontecimentos do K\u2011pop do mais antigo para o mais recente.",
    wordSearch: {
      title: "Caça-palavras",
      gridLabel: "Grade de letras",
      wordsHeading: "Palavras",
      wordsFound: "Encontradas",
      timerLabel: "Tempo",
      showWords: "Mostrar palavras",
      hideWords: "Esconder palavras",
      lettersCount: (count) => (count === 1 ? "1 letra" : `${count} letras`),
      selectionLabel: "Palavra:",
      selectionHint: "Selecione a primeira e a última letra de um nome.",
      anchorHint: (letter) => `Início: ${letter}. Marque essa letra de novo para cancelar.`,
      foundState: "encontrada",
      progress: (found, total) => `${found} de ${total}`,
      progressAnnouncement: (found, total) => `${found} de ${total} palavras.`,
      foundFeedback: (name) => `Achou: ${name}.`,
      repeatFeedback: (name) => `Você já achou ${name}.`,
      missFeedback: (letters) => `${letters} não é um dos nomes.`,
      partialFeedback: (letters) => `${letters} é só um pedaço de um nome. Marque o nome inteiro.`,
      offLineFeedback: (from, to) => `${from} e ${to} não estão em linha reta. Novo início: ${to}.`,
      cancelFeedback: "Seleção cancelada.",
      congratulations: "Parabéns!",
      resultSummary: (total, time) => `${total} palavras em ${time}.`,
      evidenceWikidataId: "ID no Wikidata:",
      evidenceClue: "Pista:",
      loading: "Carregando o caça-palavras de hoje...",
      loadError: "Não foi possível carregar o jogo.",
      artifactMissing: "O caça-palavras de hoje ainda não foi publicado.",
      retry: "Tentar novamente",
      cellAria: (row, col, letter, isSelected, isFound, isRevealed = false) => {
        const state = isFound ? ", encontrada" : isRevealed ? ", revelada" : isSelected ? ", selecionada" : "";
        return `Linha ${row + 1}, coluna ${col + 1}, letra ${letter}${state}`;
      },
    },
    strandsTitle: "Palavras conectadas de K-pop",
    strandsEyebrow: "1 tema por dia · palavra-chave do tema (spangram)",
    strandsIntro: "Ligue letras vizinhas e ache as palavras do tema e a palavra-chave do tema.",
    strandsShareHeader: (date, found, total, time) =>
      `${dailyShareHeader("strands", gameNames["pt-BR"].strands, date)}\n${found}/${total} (${time})`,
    strands: {
      title: "Palavras conectadas",
      gridLabel: "Grade de letras conectadas",
      themeLabel: "Tema",
      wordsHeading: "Palavras do tema",
      wordsFound: "Encontradas",
      spangramLabel: "Palavra-chave do tema",
      spangramFound: "palavra-chave do tema encontrada",
      spangramPending: "palavra-chave do tema ainda não encontrada",
      spangramStatusFound: "achado",
      spangramStatusPending: "ainda não",
      timerLabel: "Tempo",
      lettersCount: (count) => (count === 1 ? "1 letra" : `${count} letras`),
      selectionLabel: "Trilha:",
      selectionHint: "Toque letras vizinhas.",
      pathHint: (letters) => `Trilha: ${letters}.`,
      foundState: "encontrada",
      progress: (found, total) => `${found} de ${total}`,
      progressAnnouncement: (found, total, spangramFound) =>
        `${found} de ${total} palavras.${spangramFound ? " Palavra-chave do tema encontrada." : " Palavra-chave do tema ainda não encontrada."}`,
      foundFeedback: (name, found, total) => `Achou: ${name}. ${found} de ${total} palavras.`,
      spangramFeedback: (name, found, total) => `Palavra-chave do tema: ${name}. ${found} de ${total} palavras.`,
      repeatFeedback: (name) => `Você já achou ${name}.`,
      missFeedback: (letters) => `${letters} não é uma palavra do tema.`,
      tooShortFeedback: "A trilha precisa de pelo menos três letras.",
      cancelFeedback: "Trilha cancelada.",
      confirm: "Confirmar",
      clear: "Limpar",
      congratulations: "Parabéns!",
      resultSummary: (total, time) => `${total} palavras em ${time}.`,
      loading: "Carregando as palavras conectadas de hoje...",
      loadError: "Não foi possível carregar o jogo.",
      artifactMissing: "As palavras conectadas de hoje ainda não foram publicadas.",
      incompatibleVersion: "Esta versão do tabuleiro não é compatível com o site.",
      offline: "Sem conexão. Tente de novo quando a rede voltar.",
      retry: "Tentar novamente",
      cellAria: (row, col, letter, isSelected, isFound, isSpangram = false) => {
        const state = isFound
          ? isSpangram ? ", palavra-chave do tema encontrada" : ", encontrada"
          : isSelected ? ", na trilha" : "";
        return `Linha ${row + 1}, coluna ${col + 1}, letra ${letter}${state}`;
      },
    },
    gameNavLabel: "Jogos de K-pop",
    gameQuiz: gameNames["pt-BR"].quiz,
    gameGrid: gameNames["pt-BR"].grid,
    gameConnections: gameNames["pt-BR"].connections,
    gameNameGuess: gameNames["pt-BR"].nameGuess,
    gameWordSearch: gameNames["pt-BR"].wordSearch,
    gameMap: gameNames["pt-BR"].map,
    gameTimeline: gameNames["pt-BR"].timeline,
    gameCode: gameNames["pt-BR"].code,
    gameCrossword: gameNames["pt-BR"].crossword,
    gameStrands: gameNames["pt-BR"].strands,
    gameNavDoneToday: "concluído hoje",
    dailyNextIn: (time) => `Novo desafio em ${time}`,
    dailyNextReady: "O novo desafio já está disponível.",
    dailyNextReload: "Recarregar",
    dailyNextGame: (game) => `Próximo: ${game}`,
    dailyAllDone: "Você concluiu todos os jogos de hoje.",
    dailySetCompleteTitle: "Set do dia completo",
    dailySetCompleteBody: (sets) =>
      sets === 1 ? "1 set completo nas estatísticas." : `${sets} sets completos nas estatísticas.`,
    dailySetShare: "Compartilhar o dia",
    dailySetShareHeader: (date) => `K-pop Quiz · ${formatCalendarDate(date, "pt-BR")}`,
    statsDailySets: "Sets do dia",
    dailyDoneTitle: "Desafio de hoje concluído",
    dailyDoneBody: "O tabuleiro de hoje foi atualizado depois da sua partida. Ela continua nas suas estatísticas, e a nova versão não conta como outra partida.",
    staleDaily: (date) => `Este é o desafio de ${date}. O de hoje ainda não saiu.`,
    gameArchive: {
      link: "Jogar dias anteriores",
      kicker: "Arquivo",
      title: (game) => ARCHIVE_LIST_TITLE_PT[game],
      intro: "Escolha um dia para jogar o tabuleiro publicado naquela data. A partida do arquivo é jogo livre: não muda sua sequência nem o set do dia.",
      listLabel: "Dias publicados, do mais recente ao mais antigo",
      empty: "Ainda não há dias anteriores. O tabuleiro de hoje entra aqui amanhã.",
      entry: (number, date) => (number === null ? date : `#${number} · ${date}`),
      metaTitle: (game) => `${ARCHIVE_LIST_TITLE_PT[game]}: jogue os dias anteriores`,
      metaDescription: (game) =>
        `Todos os tabuleiros anteriores ${ARCHIVE_OF_PT[game]} de K-pop, do mais recente ao mais antigo. Jogue qualquer dia; o arquivo não conta na sequência.`,
      dayTitle: (game, number, date) =>
        number === null
          ? `${ARCHIVE_DAY_NAME_PT[game]} de K-pop de ${date}`
          : `${ARCHIVE_DAY_NAME_PT[game]} de K-pop #${number}`,
      dayMetaTitle: (game, number, date) =>
        number === null
          ? `${ARCHIVE_DAY_NAME_PT[game]} de K-pop de ${date}`
          : `${ARCHIVE_DAY_NAME_PT[game]} de K-pop #${number} de ${date}`,
      dayMetaDescription: (game, date) =>
        `Jogue o tabuleiro ${ARCHIVE_OF_PT[game]} de K-pop publicado em ${date}. Partida do arquivo, fora da sequência.`,
      dayNotice: (number, date) =>
        `${number === null ? "Desafio" : `Desafio #${number}`} de ${date}. Jogo livre: esta partida não muda sua sequência nem o set do dia.`,
      todayNotice: (game) =>
        `Este ainda é o desafio de hoje. Jogue na página do ${game} para ele contar na sequência.`,
      playToday: "Jogar o desafio de hoje",
      otherDays: "Ver outros dias",
      skipLink: "Pular para a lista de dias",
    },
    statsTitle: "Suas estatísticas",
    statsNavLabel: "Estatísticas",
    statsOpenButton: "Ver estatísticas e sequência",
    statsClose: "Fechar estatísticas",
    statsTabOverall: "Geral",
    statsPlayed: "Partidas",
    statsWinRate: "% de vitórias",
    statsCurrentStreak: "Sequência atual",
    statsMaxStreak: "Maior sequência",
    statsGraceDayUsed: "1 dia de folga usado",
    statsGraceDayHelp: "Cada sequência perdoa um dia sem partida diária, com virada à meia-noite de Brasília; ao recomeçar, o perdão volta.",
    statsOverallStreakHelp: "A sequência geral conta os dias seguidos com pelo menos um desafio diário concluído, com vitória ou derrota.",
    statsGameStreakHelp: "A sequência de cada jogo conta as vitórias seguidas em desafios diários, e uma derrota volta a zero.",
    statsWinRule: {
      overall: "A % de vitórias soma as partidas de todos os jogos. Cada aba diz o que conta como vitória naquele jogo.",
      quiz: "Vitória: acertar pelo menos metade das perguntas (5 de 10).",
      grid: "Vitória: preencher pelo menos 5 das 9 casas, sem desistir.",
      connections: "Vitória: achar as 4 categorias antes do quarto erro.",
      "name-guess": "Vitória: acertar o nome em até 6 palpites.",
      "word-search": "Vitória: achar todos os nomes, sem desistir.",
      timeline: "Vitória: pôr todos os acontecimentos na ordem certa, sem desistir.",
      map: "Vitória: acertar o país de pelo menos metade das datas (5 de 10), sem desistir.",
      code: "Vitória: descobrir o código em até 10 tentativas.",
      crossword: "Vitória: completar a grade e conferir em Verificar respostas, sem usar Revelar respostas.",
      strands: "Vitória: achar todas as palavras do tema, inclusive a palavra-chave do tema, sem desistir.",
    },
    statsGuessDistribution: "Palpites por partida",
    statsLossRow: "Derrotas",
    statsExport: "Exportar estatísticas",
    statsImport: "Importar estatísticas",
    statsReset: "Apagar dados",
    statsConfirm: "Confirmar",
    statsCancel: "Cancelar",
    statsResetConfirm: "Tem certeza de que quer apagar as estatísticas?",
    statsImportError: "O arquivo não está no formato esperado.",
    statsImportSuccess: "Estatísticas importadas.",
    statsResetSuccess: "Estatísticas apagadas.",
    statsImportConfirmTitle: "Substituir as estatísticas deste aparelho pelas do arquivo?",
    statsImportConfirmWarning:
      "Você perde o que só este aparelho tem. Um desafio diário que você já jogou aqui não conta de novo.",
    statsImportExportedAt: (date) => `Arquivo exportado em ${date}.`,
    statsImportExportedAtUnknown: "O arquivo não traz a data de exportação.",
    statsImportTotals: "Totais gerais",
    statsImportLocalColumn: "Neste aparelho",
    statsImportFileColumn: "No arquivo",
    statsImportConfirmAction: "Substituir estatísticas",
    statsWon: "Vitórias",
    statsLastPlayed: "Último desafio diário",
    statsLastPlayedNone: "Nenhum",
  },
  en: {
    meta: {
      quiz: {
        title: "Free online K-pop quiz and daily games",
        description: "Play a free online K-pop quiz with 10 questions and sources for every answer. Try the daily challenge and other games. No account needed.",
      },
      grid: {
        title: "K-pop Grid: daily 3x3 trivia puzzle",
        description: "Play K-pop Grid: fill 9 squares with groups matching each row and column by agency, formation decade and member count. 9 guesses daily.",
      },
      connections: {
        title: "K-pop Connections game: daily 4-group puzzle",
        description: "Play daily K-pop Connections: sort 16 groups into 4 secret categories by agency, formation decade or member count. Free, no account needed.",
      },
      nameGuess: {
        title: "K-pop Wordle: guess today's idol or group",
        description: "A daily K-pop Wordle game. Guess the secret idol or group in 6 tries, with colored letter clues and verified sources. Free, no account.",
      },
      wordSearch: {
        title: "K-pop Word Search: free online puzzle",
        description: "Play a free K-pop word search online. Find groups and members hidden across, down and diagonally, then check the source behind each name.",
      },
      mapPilot: {
        title: "BLACKPINK DEADLINE tour map quiz",
        description: "Test your BLACKPINK DEADLINE tour knowledge. Locate the countries for 10 tour dates on the map and check the official schedule for each answer.",
      },
      timeline: {
        title: "K-pop Timeline: daily history puzzle",
        description: "Put 5 K-pop events in chronological order in the daily timeline puzzle. Check formation dates, artist birthdays, release dates and sources after playing.",
      },
      code: {
        title: "K-pop Group Code: daily logic game",
        description: "Find today's sequence of 4 K-pop groups in up to 10 guesses, with exact and misplaced counts and sources on Wikidata. Free, no account.",
      },
      crossword: {
        title: "K-pop Crossword: group names from cited clues",
        description: "Play a K-pop crossword: find groups from clues about formation year, record label and members. Every clue cites a Wikipedia revision.",
      },
      strands: {
        title: "K-pop Strands: theme words and spangram",
        description: "Link neighboring letters to find the theme words and the theme phrase on today's grid. Every name cites a Wikipedia or Wikidata revision.",
      },
    },
    about: gameAbout.en,
    source: sourceCopy.en,
    skipLinks: {
      quiz: "Skip to the quiz",
      grid: "Skip to the grid",
      connections: "Skip to the game",
      nameGuess: "Skip to the game",
      wordSearch: "Skip to the word search",
      mapPilot: "Skip to the map game",
      timeline: "Skip to the timeline game",
      code: "Skip to the code game",
      crossword: "Skip to the crossword",
      strands: "Skip to strands",
      privacy: "Skip to the privacy policy",
      notFound: "Skip to content",
    },
    overview: {
      title: "K-pop games to test your knowledge",
      intro: "Play free in your browser, in English or Portuguese, with no account needed. Choose multiple-choice questions, word puzzles, a group grid or games about dates and places.",
      modesTitle: "Choose your K-pop game",
      modesBody: "Each game has its own rules. Pick the challenge you want to play:",
      games: {
        quiz: { title: "K-pop quiz", description: "Answer 10 multiple-choice questions about groups, members and dates, with a source for every answer." },
        grid: { title: "K-pop Group Grid", description: "Find groups that match each row and column rule, such as agency, formation decade and member count. You have 9 squares and 9 guesses." },
        connections: { title: "K-pop Connections", description: "Sort 16 names into 4 categories of 4. Find what the names have in common before making 4 mistakes." },
        nameGuess: { title: "K-pop Name Guess", description: "Find today's artist or group in up to 6 guesses. Colors show which letters belong in the name and which are in the right position." },
        wordSearch: { title: "K-pop Word Search", description: "Find K-pop names across, down or diagonally. Reveal the word list if you need help." },
        mapPilot: { title: "BLACKPINK tour map", description: "Locate the countries for 10 dates on BLACKPINK's DEADLINE tour. Check the official schedule in the sources for each answer." },
        timeline: { title: "K-pop Timeline", description: "Put K-pop events in chronological order. After checking your order, see the dates and sources behind the facts." },
        code: { title: "K-pop Group Code", description: "Find a sequence of 4 groups among 6 catalog symbols in up to 10 guesses, with exact and misplaced position counts." },
        crossword: { title: "K-pop Crossword", description: "Fill the grid with group names from clues about formation year, record label and members. Every clue has a Wikipedia source." },
        strands: { title: "K-pop Strands", description: "Link neighboring letters to find the theme words and the theme phrase. Every letter on the board belongs to a word." },
      },
      quizTitle: "How the 10-question quiz works",
      quizBody: "Pick an option for each question and submit your answer. Then read the explanation and source, even if you got it wrong. At the end, see your score and review your answers.",
      settingsBody: "In the General quiz, you can filter by the decade the groups formed. The Daily quiz offers the day's round of questions. Choose Assisted for clues, Standard to open clues at a cost in points or Expert to play without clues. The optional timer gives you 20 seconds per question.",
      recordsTitle: "Sources and browser storage",
      recordsBody: "Quiz questions link to Wikipedia or Wikidata revisions and identify where the fact appears in the source. The map game uses BLACKPINK's official tour schedule and MusicBrainz references. Statistics and preferences are saved in this browser; clearing local data removes those records.",
    },
    eyebrow: "10 questions · multiple choice",
    title: "Free online K-pop quiz",
    intro: "Test your knowledge of groups, members and dates. Answer 10 questions with no account needed and check the source for every answer.",
    languageLabel: "Language",
    languageName: "Português",
    homeLabel: "K-pop Quiz, home",
    attribution: "Data",
    and: "and",
    loading: "Loading the game...",
    loadError: "The game could not be loaded.",
    artifactMissing: "This game is not available in English yet.",
    artifactInvalid: "The game data could not be read.",
    errorDatasetIntegrity: "The game data could not be read.",
    retry: "Try again",
    reload: "Try again",
    empty: "This quiz has no questions yet.",
    quizReplayUnavailable: "There are not enough questions for this language, mode and filter combination.",
    quizReplayRepeats: "Only ten questions match these options. Play again repeats this round's questions.",
    quizReplayLegacyRepeats: "Play again repeats this round's questions.",
    quizResumeIncompatible: "Could not resume the saved game: it does not match the current data. Start a new round.",
    quizResumeInvalid: "The saved progress is invalid and was discarded. Start a new game.",
    quizStorageUnavailable: "Local storage is unavailable; progress for this round will not be saved.",
    consentLabel: "Privacy preferences",
    consentText: "Can we use Google cookies to count how many people play? The game works the same if you decline.",
    consentAccept: "Allow",
    consentReject: "No",
    consentPreferences: "Privacy preferences",
    consentPrivacyLink: "Privacy policy",
    privacyLink: "Privacy",
    howToPlayTitle: "How to play",
    quizHowToPlay: [
      "Start with the daily quiz or pick the general quiz. Under Customize, pick a mode. Assisted shows clues, Standard lets you open a clue for a few points, and Expert has no clues.",
      "If you like, filter by the decade the groups formed and limit each question to 20 seconds.",
      "Answer 10 multiple-choice questions. Each correct answer adds points.",
      "After each answer, you see the correct answer and its source.",
    ],
    gridHowToPlay: [
      "Each square crosses a row rule with a column rule, such as agency, formation decade or number of members.",
      "Pick a square and search for a group that fits both rules.",
      "You have 9 guesses for 9 squares. Wrong guesses count too.",
      "Each group fits one square only. Once a group is placed correctly, you can't use it again.",
    ],
    connectionsHowToPlay: [
      "The 16 K-pop groups form 4 categories of 4, such as record label, formation decade or member count.",
      "Select 4 names and submit. If they share a category, it leaves the board.",
      "You can make 4 mistakes. When 3 of your 4 names share a category, the game tells you.",
      "Color shows how hard a category is: yellow is the easiest and purple the hardest.",
    ],
    nameGuessHowToPlay: [
      "Find the name of a K-pop artist or group in up to 6 guesses.",
      "A guess must have as many letters as the name and be on the list of accepted names. Spaces and symbols are left out.",
      "Green: right letter, right spot. Yellow: the letter is in the name, in another spot. Gray: the letter is not in the name.",
      "With high-contrast colors on, blue replaces green and orange replaces yellow.",
    ],
    wordSearchHowToPlay: [
      "The theme's names are hidden in straight lines: across, down or diagonal, and they can run backwards.",
      "Select the first and last letter of a name, or drag from one end to the other. To cancel, tap the first letter again or press Esc.",
      "With a keyboard, move with the arrow keys and mark the start and end with Enter or Space.",
      "The list shows how many letters each name has. If you get stuck, use \"Show words\". At the end, \"Show source\" lists the Wikipedia or Wikidata revision behind each name.",
    ],
    mapHowToPlay: [
      "Read the tour date, select the highlighted country on the map or its name in the list, then press \"Answer\". On wide screens the list sits beside the map. On smaller screens the countries are in a menu in the bar at the bottom, and a tap on the map zooms into that region. In the zoomed map each country of the round has a round target, drawn as a ring around small ones such as Singapore.",
      "With a keyboard, press Tab to reach a country, Enter to select it, and \"Answer\" to submit.",
      "After you answer, the bar at the bottom of the screen shows the correct country and links to the official schedule and MusicBrainz. Press Enter or \"Next date\" to continue. On the last question, the button reads \"See result\".",
      "At the end, \"Show source\" lists the round's dates with your answer and the sources for each. A date on the schedule does not confirm that the show took place.",
    ],
    timelineHowToPlay: [
      "Drag or use the ↑ and ↓ buttons to arrange events in chronological order.",
      "Click 'Check order' to submit your single daily attempt.",
      "Reveal exact dates and inspect sources for each event.",
    ],
    codeHowToPlay: [
      "The daily code is a sequence of 4 distinct groups chosen from the board's 6 symbols. Pick a group for each position and submit your guess.",
      "You have 10 guesses. After each one, the game shows how many groups are in the exact position and how many belong to the code but sit elsewhere. The counts do not tell you which positions you got right. Sending a guess again costs no attempt.",
      "Click or tap a position's option to change its group. With a keyboard, use the arrow keys. The final result reveals the code and the source of each group.",
    ],
    crosswordHowToPlay: [
      "Tap or click a clue to pick its word, then type the group's name. Where two words cross, tap or click the square again to switch between across and down. Leave out spaces, punctuation and accents, but keep numbers.",
      "With a keyboard, each arrow key moves to the next square in its direction and Tab moves to the next square, row by row. A letter where two words cross counts for both.",
      "Check your answers as often as you like. Each check marks the squares that are wrong or empty. To stop, finish the round and see the answers and the source of each clue.",
    ],
    strandsHowToPlay: [
      "Today's theme sits at the top. Link neighboring letters, including diagonals, to form the theme words. Each cell belongs to at most one word, and every letter on the board is part of the solution.",
      "Drag to draw a trail and release to confirm. With cell-by-cell taps, use Submit or Enter to check and Clear or Esc to discard. With a keyboard, move with the arrows and extend with Space.",
      "The theme phrase spans opposite sides of the board and sums up the theme. Progress shows how many words you found and whether the theme phrase is out. At the end, Show source lists the revision behind each name.",
    ],
    questionCounter: (current, total) => `Question ${current} of ${total}`,
    score: "Score",
    points: "points",
    setupKicker: "Before you start",
    setupTitle: "Set up your game",
    chooseDifficulty: "Choose a mode",
    chooseDecades: "Filter by formation decade",
    decadeHelp: "With no decade selected, the quiz uses all of them.",
    decadeLabel: (decade) => `${decade}s`,
    roundRules: "10 multiple-choice questions. After each answer, you see the source.",
    customize: "Customize",
    customizeSummary: (modeName, timerEnabled, decades) => [
      `${modeName} mode`,
      timerEnabled ? "20 seconds per question" : "no time limit",
      ...(decades.length ? [decades.map((decade) => `${decade}s`).join(", ")] : []),
    ].join(" · "),
    difficultyName: (difficulty) => ({ assisted: "Assisted", standard: "Standard", expert: "Expert" })[difficulty],
    difficultyDescription: (difficulty) => ({
      assisted: "Shows a clue whenever it doesn't give the answer away.",
      standard: "Starts with no clue. You can open one for a few points.",
      expert: "No clues. Each correct answer is worth more.",
    })[difficulty],
    start: "Start game",
    enableTimer: "Limit each question to 20 seconds",
    clue: "Clue",
    revealClue: (cost) => `Show clue (-${cost} points)`,
    clueRevealed: "Clue shown",
    noClue: "No clue for this question.",
    time: "Time",
    seconds: "s",
    check: "Submit answer",
    next: "Next question",
    finish: "See results",
    correct: "Correct.",
    incorrect: "Not this time.",
    timedOut: "Time's up.",
    answerWas: "Correct answer",
    evidence: "Answer source",
    showSource: "Show source",
    hideSource: "Hide source",
    revision: "revision",
    declaredReference: "Cited reference",
    resultTitle: "Game over",
    restart: "Play again",
    giveUp: "Give up",
    giveUpConfirmTitle: "Give up this game?",
    giveUpConfirmBody: "You will lose your progress in this game.",
    giveUpConfirmAction: "Yes, give up",
    revealConfirmTitle: "Reveal the answers?",
    revealConfirmBody: "You will end this game and see every answer.",
    revealConfirmAction: "Yes, reveal",
    cancel: "Cancel",
    chooseAnswer: "Choose an answer to continue.",
    submitHint: "Pick an option and confirm with Submit answer.",
    themeLabel: "Theme",
    themeAuto: "System theme",
    themeLight: "Light theme",
    themeDark: "Dark theme",
    themeSwitchTo: "Switch to",
    totalTime: "Total time",
    cluesUsed: "Clues used",
    shareHints: (count) => (count === 1 ? "1 clue" : `${count} clues`),
    correctCountLabel: "Correct answers",
    share: "Share result",
    copyResult: "Copy result",
    copiedToClipboard: "Result copied.",
    shareTextLabel: "Result text",
    shareFailed: "Could not copy. Select the text below and copy it.",
    reportAnswer: {
      link: "Is this answer wrong?",
      notice: "The report opens on GitHub and needs an account there.",
      gameName: (game) => reportGameName("en", game),
      title: (game, date) => `Wrong answer: ${reportGameName("en", game)} · ${date}`,
      intro: "Wrong answer report from K-pop Quiz.",
      game: "Game",
      date: "Reference date",
      locale: "Language",
      sources: "Source revisions",
      noSources: "none in the result",
      moreSources: (count) => `and ${count} more`,
      prompt: "### What is wrong?\n\nSay which answer looks wrong and, if you can, where the right information is.",
    },
    reviewTitle: "Your answers",
    yourAnswer: "Your answer",
    correctAnswer: "Correct answer",
    noAnswer: "No answer",
    collectionTitle: "Choose a game",
    generalGameTitle: "General quiz",
    quizGeneralInProgress: (question, total) => `You stopped at question ${question} of ${total}. Pick it to continue.`,
    quizDailyDoneGeneralNote: (question, total) => `General quiz at question ${question} of ${total}.`,
    quizOtherLocaleRound: (daily, question, total) =>
      `You have a ${daily ? "daily quiz" : "general quiz"} in progress in Portuguese, at question ${question} of ${total}. Starting a game here does not delete it.`,
    quizOtherLocaleResume: "Continue in Portuguese",
    quizOtherLocaleHint: (question) => `Game in Portuguese at question ${question} · Continue in Portuguese`,
    quizOtherLocaleStale: (daily) =>
      `You have a ${daily ? "daily quiz" : "general quiz"} in progress in Portuguese, but it no longer matches today's quiz data.`,
    quizOtherLocaleStaleHint: "Your game in Portuguese can no longer continue",
    quizPlayGeneral: "Play the general quiz",
    quizOpenSetup: "Set up a round",
    quizDailyDoneResult: "You already finished today's daily quiz. This is your saved result, and it counts once in your stats.",
    quizDailyDoneBody: "You already finished today's daily quiz, and it counts once in your stats. The detailed result is not saved here.",
    quizScoreReadingLow: "A rough start",
    quizScoreReadingMid: "About half right",
    quizScoreReadingHigh: "Well done",
    quizScoreReadingPerfect: "Perfect score",
    generalGameDescription: "Questions about history, releases and members.",
    dailyGameTitle: "Daily quiz",
    dailyGameDescription: "Today's questions, with a result you can share.",
    shareDailyHeader: (date, correct, total) => `${dailyShareHeader("quiz", gameNames.en.quiz, date)}\n${correct}/${total}`,
    mediaAltClue: "Photo used as a clue for this question",
    mediaCreator: "Photo:",
    mediaSource: "Image source",
    mediaUnavailable: "Image unavailable",
    gridTitle: "K-pop Group Grid",
    gridEyebrow: "9 squares · 9 guesses",
    gridIntro: "In each square, pick a group that fits both the row rule and the column rule.",
    gridGuessesLeft: (count) => (count === 1 ? "1 guess left" : `${count} guesses left`),
    gridCorrectCount: (correct, total) => `${correct} of ${total} squares correct`,
    gridCellLabel: (row, col, rowLabel, colLabel, status) => `Row ${row + 1}, ${rowLabel}. Column ${col + 1}, ${colLabel}. ${status}`,
    gridCellEmpty: "Empty. Pick a group",
    gridCellRevealed: (groupName) => `Revealed: ${groupName}`,
    gridCellSolved: (groupName) => `Correct: ${groupName}`,
    gridCellFailed: (lastAttempt) => (lastAttempt ? `Not accepted: you tried ${lastAttempt}` : "Not accepted"),
    gridPickerTitle: "Pick a group",
    gridPickerCriteria: (row, col) => `${row} and ${col}`,
    gridPickerSearchPlaceholder: "Search groups...",
    gridPickerSearchLabel: "Search groups by name",
    gridPickerNoMatches: "No groups found.",
    gridPickerResultsCount: (count) => (count === 1 ? "1 group found" : `${count} groups found`),
    gridAlreadyUsedError: "this group is already in another square.",
    gridAlreadyUsedBadge: "Used in another square",
    gridTriedHereBadge: "Already tried here",
    gridClosePicker: "Close",
    gridGameOverTitle: "Game over",
    gridGameOverSummary: (correct, guesses) => `${correct} of 9 squares correct in ${guesses} guesses`,
    gridHighContrastShare: "No-color version (high contrast)",
    gridHint: "Pick a square, then a group for it.",
    gridGuessRight: (groupName) => `Correct: ${groupName}.`,
    gridGuessWrong: (groupName) => `Not accepted: ${groupName}.`,
    gridGuessWrongFit: (groupName, rowLabel, colLabel, fit) => {
      if (fit === "row") {
        return `Not accepted: ${groupName}. Fits “${rowLabel}”, but not “${colLabel}”.`;
      }
      if (fit === "col") {
        return `Not accepted: ${groupName}. Fits “${colLabel}”, but not “${rowLabel}”.`;
      }
      if (fit === "neither") {
        return `Not accepted: ${groupName}. Fits neither “${rowLabel}” nor “${colLabel}”.`;
      }
      return `Not accepted: ${groupName}.`;
    },
    gridCatalogLimit: "No recorded source here. See the FAQ.",
    gridAlreadyTried: (groupName) => `Already tried here: ${groupName}.`,
    gridNoGuessSpent: "No guess spent.",
    gridReviewCatalogNote: "The list shows only what the catalog proves with a source. A real group can be left out when one of the rules lacks proof.",
    gridReviewTitle: "Answers and sources",
    gridReviewCorrect: "Correct",
    gridReviewWrong: "Not accepted",
    gridReviewEmpty: "Empty",
    gridSourcesSummary: (count) => (count === 1 ? "1 source" : `${count} sources`),
    gridSourceLocator: "Location in source:",
    gridLocatorExtract: (start, end) => `extract characters ${start}–${end}`,
    gridLocatorWikitext: (start, end) => `page source characters ${start}–${end}`,
    gridLocatorClaim: (property) => `statement ${property} and its reference`,
    gridReviewCellHeader: (row, col) => `Row ${row + 1}, column ${col + 1}`,
    gridAcceptedAnswers: "Accepted answers:",
    gridShareHeader: (date, correct, guesses) => `${dailyShareHeader("grid", gameNames.en.grid, date)}\n${correct}/9 correct (${guesses} guesses)`,
    gridAxesHeader: "Rules",
    gridCategoryFormation: "Formation",
    gridCategoryAgency: "Agency",
    gridCategoryMembers: "Members",
    gridCorrected: "This challenge was corrected. Progress from the previous version cannot be resumed. New guesses are saved in this corrected version.",
    gridDailyMissing: "Today's grid could not be generated or is temporarily unavailable.",
    connectionsTitle: "K-pop Connections",
    connectionsEyebrow: "4 categories · 16 K\u2011pop groups",
    connectionsIntro: "Sort the 16 K\u2011pop groups into 4 categories of 4. You can make 4 mistakes.",
    connectionsMistakesRemaining: (count) => (count === 1 ? "1 mistake left" : `${count} mistakes left`),
    connectionsOneAway: "Close. 3 of these names share a category.",
    connectionsAlreadyGuessed: "You already tried this combination.",
    connectionsShuffle: "Shuffle",
    connectionsDeselectAll: "Clear selection",
    connectionsSubmit: "Submit",
    connectionsGameOverWon: "You won",
    connectionsGameOverLost: "Game over",
    connectionsResultSummaryWon: (mistakes) =>
      mistakes === 0 ? "No mistakes." : `${mistakes} ${mistakes === 1 ? "mistake" : "mistakes"}.`,
    connectionsResultSummaryLost: "You used all 4 mistakes.",
    connectionsShareHeader: (date) => `${dailyShareHeader("connections", gameNames.en.connections, date)}`,
    connectionsShareResultLine: (solved) => `Result: ${solved}/4 categories`,
    connectionsShareGuessesLine: (guesses, mistakes) =>
      `Guesses: ${guesses} (${mistakes} ${mistakes === 1 ? "mistake" : "mistakes"})`,
    connectionsHighContrastShare: "No-color version (high contrast)",
    connectionsCategorySolvedAria: (difficulty, label, items) => `Level ${difficulty}: ${label}. Names: ${items}.`,
    connectionsBoardAria: "Connections board",
    connectionsSolvedAria: "Categories found",
    connectionsItemsAria: "Names to sort",
    connectionsLevelAria: "Level",
    connectionsHint: "Pick 4 names that share something, then submit.",
    connectionsWrong: "Wrong. These 4 names are not a category.",
    connectionsSolved: (label) => `Category found: ${label}.`,
    connectionsSourceItem: (name, site) => `${name}: ${site}.`,
    nameGuessTitle: "K-pop Name Guess",
    nameGuessEyebrow: "6 guesses · 1 name a day",
    nameGuessIntro: "Find today's K\u2011pop artist or group. After each guess, colors show which letters are right.",
    nameGuess: {
      title: "Guess the name",
      subtitle: "Today's name",
      attemptsLeft: "Guesses left",
      enter: "ENTER",
      backspace: "DEL",
      notEnoughLetters: "Fill in every letter.",
      tooManyLetters: (length) => `Today's name has ${length} letters.`,
      notInWordList: "That name isn't on the list of accepted guesses.",
      alreadyGuessed: "You already tried that word.",
      wonTitle: "You got it!",
      lostTitle: "Not this time",
      targetWas: "The answer was",
      copied: "Result copied.",
      shareFailed: "Could not copy. Select the text below and copy it.",
      shareTextLabel: "Result text",
      highContrast: "High-contrast colors",
      showSource: "Show source",
      hideSource: "Hide source",
      debutYear: "Debut",
      agency: "Agency",
      members: "Members",
      loading: "Loading today's game...",
      loadError: "The game could not be loaded.",
      artifactMissing: "Today's game has not been published yet.",
      retry: "Try again",
      boardAria: "Guesses",
      rowAria: (row) => `Guess ${row}`,
      emptyTile: (pos) => `Position ${pos}: empty`,
      activeTile: (pos, letter) => `Position ${pos}: letter ${letter}`,
      correctTile: (pos, letter) => `Position ${pos}: letter ${letter}, right spot`,
      presentTile: (pos, letter) => `Position ${pos}: letter ${letter}, in another spot`,
      absentTile: (pos, letter) => `Position ${pos}: letter ${letter}, not in the name`,
      keyboardAria: "Keyboard",
    },
    wordSearchTitle: "K-pop Word Search",
    wordSearchEyebrow: "1 theme a day · 8 directions",
    wordSearchIntro: "Find the theme's names hidden in the grid, in any direction.",
    wordSearchShareHeader: (date, found, total, time) =>
      `${dailyShareHeader("wordSearch", gameNames.en.wordSearch, date)}\n${found}/${total} (${time})`,
    mapEyebrow: "10 dates per round · DEADLINE tour",
    mapTitle: "K-pop Map Quiz: BLACKPINK",
    mapIntro: "For each tour date, pick on the map the country the official schedule listed.",
    mapShareHeader: (date) => `${dailyShareHeader("mapPilot", gameNames.en.map, date)}`,
    nameGuessShareHeader: (date, score) => `${dailyShareHeader("nameGuess", gameNames.en.nameGuess, date)}\n${score}`,
    codeTitle: "K-pop Group Code",
    codeEyebrow: "10 guesses · 4 positions",
    codeIntro: "Find four different catalog groups in the day's secret order.",
    codeSequenceNote: "The sequence is the same in every game you play that day.",
    codeAttemptsLeft: () => "Guesses left",
    codeYourGuess: "Your guess",
    codePosition: "Position",
    codeChooseGroup: "Choose a group",
    codeSubmit: "Submit guess",
    codeChooseAll: "Choose all four groups. No attempt used.",
    codeChooseDistinct: "Choose four different groups. No attempt used.",
    codeAlreadyGuessed: "You already tried that guess. No attempt used.",
    codeAttemptFeedback: (attempt, exact, misplaced, remaining) =>
      `Attempt ${attempt}: ${exact} exact, ${misplaced} misplaced. ${remaining} ${remaining === 1 ? "attempt" : "attempts"} remaining.`,
    codeGuessSummary: (exact, misplaced) => `${exact} exact · ${misplaced} misplaced`,
    codeHistoryHeading: "Guess history",
    codeResultWon: "Code solved!",
    codeResultLost: "Attempts exhausted",
    codeSecretLabel: "Secret sequence",
    codeAttemptsUsed: "Attempts used",
    codeAboutGroups: "About the groups",
    codeShareHeader: (date) => `${dailyShareHeader("code", gameNames.en.code, date)}`,
    codeShareWon: (attempts) => `Code solved in ${attempts} ${attempts === 1 ? "attempt" : "attempts"}.`,
    codeShareLost: "Code not found in 10 attempts.",
    codeShareAttemptsLine: (attempts) => `Attempts: ${attempts}`,
    codeArtifactMissing: "Today's code has not been published yet. Try again later.",
    crosswordTitle: "K-pop Crossword",
    crosswordEyebrow: "1 grid a day · cited clues",
    crosswordIntro: "Use the clues to write the group names in the grid.",
    crosswordBoardLabel: "Crossword grid",
    crosswordCluesHeading: "Clues",
    crosswordAcross: "Across",
    crosswordDown: "Down",
    crosswordClue: (number, direction, clue, length) => `${number} ${direction}: ${clue} (${length})`,
    crosswordCellLabel: (row, col, clues) => `Row ${row}, column ${col}. ${clues}`,
    crosswordCheck: "Check answers",
    crosswordReveal: "Reveal answers",
    crosswordHint: "Pick a clue and type the name.",
    crosswordWrong: (squares) => (squares === 1 ? "1 square to fix." : `${squares} squares to fix.`),
    crosswordResultWon: "Crossword completed!",
    crosswordResultRevealed: "Answers revealed",
    crosswordSummaryWon: (checks) => (checks === 1 ? "Solved on the first check." : `Solved in ${checks} checks.`),
    crosswordSummaryRevealed: (correct, total) => `${correct} of ${total} words right before finishing.`,
    crosswordSourceClue: "Clue:",
    crosswordArtifactMissing: "Today's crossword has not been published yet. Try again later.",
    crosswordOmitted: "There is no crossword today: no grid passed the clue checks. Come back tomorrow.",
    crosswordUnavailable: "Today's crossword is unavailable: it could not be generated. Come back tomorrow.",
    timelineTitle: "K-pop Timeline",
    timelineEyebrow: "Daily challenge",
    timelineIntro: "Order the K\u2011pop events from earliest to latest.",
    wordSearch: {
      title: "Word search",
      gridLabel: "Letter grid",
      wordsHeading: "Words",
      wordsFound: "Found",
      timerLabel: "Time",
      showWords: "Show words",
      hideWords: "Hide words",
      lettersCount: (count) => (count === 1 ? "1 letter" : `${count} letters`),
      selectionLabel: "Word:",
      selectionHint: "Select the first and last letter of a name.",
      anchorHint: (letter) => `Start: ${letter}. Select that letter again to cancel.`,
      foundState: "found",
      progress: (found, total) => `${found} of ${total}`,
      progressAnnouncement: (found, total) => `${found} of ${total} words.`,
      foundFeedback: (name) => `Found: ${name}.`,
      repeatFeedback: (name) => `You already found ${name}.`,
      missFeedback: (letters) => `${letters} is not one of the names.`,
      partialFeedback: (letters) => `${letters} is only part of a name. Mark the whole name.`,
      offLineFeedback: (from, to) => `${from} and ${to} are not in a straight line. New start: ${to}.`,
      cancelFeedback: "Selection canceled.",
      congratulations: "Well done!",
      resultSummary: (total, time) => `${total} words in ${time}.`,
      evidenceWikidataId: "Wikidata ID:",
      evidenceClue: "Clue:",
      loading: "Loading today's word search...",
      loadError: "The game could not be loaded.",
      artifactMissing: "Today's word search has not been published yet.",
      retry: "Try again",
      cellAria: (row, col, letter, isSelected, isFound, isRevealed = false) => {
        const state = isFound ? ", found" : isRevealed ? ", revealed" : isSelected ? ", selected" : "";
        return `Row ${row + 1}, column ${col + 1}, letter ${letter}${state}`;
      },
    },
    strandsTitle: "K-pop Strands",
    strandsEyebrow: "1 theme a day · theme phrase (spangram)",
    strandsIntro: "Link neighboring letters to find the theme words and the theme phrase.",
    strandsShareHeader: (date, found, total, time) =>
      `${dailyShareHeader("strands", gameNames.en.strands, date)}\n${found}/${total} (${time})`,
    strands: {
      title: "Strands",
      gridLabel: "Connected letter grid",
      themeLabel: "Theme",
      wordsHeading: "Theme words",
      wordsFound: "Found",
      spangramLabel: "Theme phrase",
      spangramFound: "theme phrase found",
      spangramPending: "theme phrase not found yet",
      spangramStatusFound: "found",
      spangramStatusPending: "not yet",
      timerLabel: "Time",
      lettersCount: (count) => (count === 1 ? "1 letter" : `${count} letters`),
      selectionLabel: "Path:",
      selectionHint: "Tap neighboring letters.",
      pathHint: (letters) => `Path: ${letters}.`,
      foundState: "found",
      progress: (found, total) => `${found} of ${total}`,
      progressAnnouncement: (found, total, spangramFound) =>
        `${found} of ${total} words.${spangramFound ? " Theme phrase found." : " Theme phrase not found yet."}`,
      foundFeedback: (name, found, total) => `Found: ${name}. ${found} of ${total} words.`,
      spangramFeedback: (name, found, total) => `Theme phrase: ${name}. ${found} of ${total} words.`,
      repeatFeedback: (name) => `You already found ${name}.`,
      missFeedback: (letters) => `${letters} is not a theme word.`,
      tooShortFeedback: "The path needs at least three letters.",
      cancelFeedback: "Path canceled.",
      confirm: "Submit",
      clear: "Clear",
      congratulations: "Well done!",
      resultSummary: (total, time) => `${total} words in ${time}.`,
      loading: "Loading today's strands...",
      loadError: "The game could not be loaded.",
      artifactMissing: "Today's strands puzzle has not been published yet.",
      incompatibleVersion: "This board version is not compatible with the site.",
      offline: "You're offline. Try again once you're connected.",
      retry: "Try again",
      cellAria: (row, col, letter, isSelected, isFound, isSpangram = false) => {
        const state = isFound
          ? isSpangram ? ", theme phrase found" : ", found"
          : isSelected ? ", on path" : "";
        return `Row ${row + 1}, column ${col + 1}, letter ${letter}${state}`;
      },
    },
    gameNavLabel: "K-pop games",
    gameQuiz: gameNames.en.quiz,
    gameGrid: gameNames.en.grid,
    gameConnections: gameNames.en.connections,
    gameNameGuess: gameNames.en.nameGuess,
    gameWordSearch: gameNames.en.wordSearch,
    gameMap: gameNames.en.map,
    gameTimeline: gameNames.en.timeline,
    gameCode: gameNames.en.code,
    gameCrossword: gameNames.en.crossword,
    gameStrands: gameNames.en.strands,
    gameNavDoneToday: "done today",
    dailyNextIn: (time) => `New puzzle in ${time}`,
    dailyNextReady: "The new puzzle is out.",
    dailyNextReload: "Reload",
    dailyNextGame: (game) => `Next: ${game}`,
    dailyAllDone: "You finished all of today's games.",
    dailySetCompleteTitle: "Daily set complete",
    dailySetCompleteBody: (sets) =>
      sets === 1 ? "1 completed set in your stats." : `${sets} completed sets in your stats.`,
    dailySetShare: "Share the day",
    dailySetShareHeader: (date) => `K-pop Quiz · ${formatCalendarDate(date, "en")}`,
    statsDailySets: "Daily sets",
    dailyDoneTitle: "Today's challenge is done",
    dailyDoneBody: "Today's board was updated after you played it. Your game stays in your stats, and the new version does not count as another game.",
    staleDaily: (date) => `This is the challenge from ${date}. Today's is not out yet.`,
    gameArchive: {
      link: "Play past puzzles",
      kicker: "Archive",
      title: (game) => ARCHIVE_LIST_TITLE_EN[game],
      intro: "Pick a day to play the board published on that date. Archive games are free play: they don't change your streak or the daily set.",
      listLabel: "Published days, newest first",
      empty: "No past days yet. Today's board shows up here tomorrow.",
      entry: (number, date) => (number === null ? date : `#${number} · ${date}`),
      metaTitle: (game) => `${ARCHIVE_LIST_TITLE_EN[game]}: play past puzzles`,
      metaDescription: (game) =>
        `Every past K-pop ${ARCHIVE_DAY_NAME_EN[game]} board, newest first. Play any day; archive games don't count toward your streak.`,
      dayTitle: (game, number, date) =>
        number === null
          ? `K-pop ${ARCHIVE_DAY_NAME_EN[game]}, ${date}`
          : `K-pop ${ARCHIVE_DAY_NAME_EN[game]} #${number}`,
      dayMetaTitle: (game, number, date) =>
        number === null
          ? `K-pop ${ARCHIVE_DAY_NAME_EN[game]}, ${date}`
          : `K-pop ${ARCHIVE_DAY_NAME_EN[game]} #${number}, ${date}`,
      dayMetaDescription: (game, date) =>
        `Play the K-pop ${ARCHIVE_DAY_NAME_EN[game]} board published on ${date}. Archive game, outside your streak.`,
      dayNotice: (number, date) =>
        `${number === null ? "Puzzle" : `Puzzle #${number}`} from ${date}. Free play: this game doesn't change your streak or the daily set.`,
      todayNotice: (game) =>
        `This is still today's puzzle. Play it on the ${game} page so it counts toward your streak.`,
      playToday: "Play today's puzzle",
      otherDays: "See other days",
      skipLink: "Skip to the list of days",
    },
    statsTitle: "Your stats",
    statsNavLabel: "Stats",
    statsOpenButton: "See stats and streak",
    statsClose: "Close stats",
    statsTabOverall: "Overall",
    statsPlayed: "Played",
    statsWinRate: "Win %",
    statsCurrentStreak: "Current streak",
    statsMaxStreak: "Best streak",
    statsGraceDayUsed: "1 grace day used",
    statsGraceDayHelp: "Each streak forgives one missed daily challenge day, changing at midnight in São Paulo; starting a new streak restores the grace day.",
    statsOverallStreakHelp: "The overall streak counts consecutive days with at least one daily challenge finished, win or lose.",
    statsGameStreakHelp: "Each game's streak counts consecutive daily challenge wins, and a loss sets it back to zero.",
    statsWinRule: {
      overall: "Win % counts the rounds of every game. Each tab says what counts as a win in that game.",
      quiz: "Win: answer at least half the questions right (5 of 10).",
      grid: "Win: fill at least 5 of the 9 squares, without giving up.",
      connections: "Win: find the 4 categories before the fourth mistake.",
      "name-guess": "Win: guess the name in 6 tries or fewer.",
      "word-search": "Win: find every name, without giving up.",
      timeline: "Win: put every event in the right order, without giving up.",
      map: "Win: get the country right for at least half the dates (5 of 10), without giving up.",
      code: "Win: crack the code in 10 tries or fewer.",
      crossword: "Win: fill the grid and confirm with Check answers, without using Reveal answers.",
      strands: "Win: find every theme word, including the theme phrase, without giving up.",
    },
    statsGuessDistribution: "Guesses per game",
    statsLossRow: "Losses",
    statsExport: "Export stats",
    statsImport: "Import stats",
    statsReset: "Clear data",
    statsConfirm: "Confirm",
    statsCancel: "Cancel",
    statsResetConfirm: "Are you sure you want to clear your stats?",
    statsImportError: "The file is not in the expected format.",
    statsImportSuccess: "Stats imported.",
    statsResetSuccess: "Stats cleared.",
    statsImportConfirmTitle: "Replace the stats on this device with the ones in the file?",
    statsImportConfirmWarning:
      "You lose anything that is only on this device. A daily challenge you already played here does not count again.",
    statsImportExportedAt: (date) => `File exported on ${date}.`,
    statsImportExportedAtUnknown: "The file has no export date.",
    statsImportTotals: "Overall totals",
    statsImportLocalColumn: "On this device",
    statsImportFileColumn: "In the file",
    statsImportConfirmAction: "Replace stats",
    statsWon: "Wins",
    statsLastPlayed: "Last daily challenge",
    statsLastPlayedNone: "None",
  },
};

export function getMessages(locale: Locale): Messages {
  return catalogs[locale];
}
