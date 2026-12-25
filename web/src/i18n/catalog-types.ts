import type { GameId } from "../lib/player-stats";
import type { PlayMode } from "../lib/quiz-types";
import type { GameAboutMessages } from "./game-about";
import type { SourceMessages } from "./source";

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
  formationYear: string;
  recordLabel: string;
  artistDescription: string;
  requestHint: string;
  revealHint: string;
  hintWarning: string;
  hintsUsed: (count: number) => string;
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
  viewSource: string;
  openSource: string;
  openWikidataNamed: (entity: string) => string;
  openSourceNamed: (site: string, entity: string) => string;
  photocardVerdict: {
    grid: { win: string; partial: string; loss: string; giveUp: string; };
    connections: { win: string; partial: string; loss: string; giveUp: string; };
    nameGuess: { win: string; loss: string; giveUp: string; };
    wordSearch: { win: string; giveUp: string; };
    mapPilot: { win: string; partial: string; loss: string; giveUp: string; };
    timeline: { win: string; partial: string; loss: string; giveUp: string; };
    code: { win: string; loss: string; giveUp: string; };
    crossword: { win: string; giveUp: string; };
    strands: { win: string; giveUp: string; };
  };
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
  authorCredit: string;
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
  gamesMenuButton: string;
  gamesMenuLabel: (done: number, total: number) => string;
  gamesMenuTitle: string;
  activeStreak: (days: number) => string;
  gamesMenuProgress: (done: number, total: number) => string;
  gamesMenuClose: string;
  gameStatePlaying: string;
  gameStateDone: string;
  gameStateOff: string;
  gameBlurb: Record<SeoRouteKey, string>;
  hubTitle: string;
  hubUseGeneral: string;
  hubUseDaily: string;
  hubGeneralResume: (question: number, total: number) => string;
  hubPlay: string;
  hubDailyDone: string;
  hubDailyDoneScore: (correct: number, total: number) => string;
  hubSeeResult: string;
  resultCard: ResultCardMessages;
  reviewFilterLabel: string;
  reviewFilterWrong: string;
  reviewFilterAll: string;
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
    homeTitle: string;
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
  codeAttemptsLeft: (remaining: number) => string;
  codeYourGuess: string;
  codePosition: string;
  codeGroupsLabel: string;
  codePickHint: string;
  codeSlotLabel: (position: number, name: string | null) => string;
  codeSlotsFull: string;
  codePlaced: (name: string, position: number) => string;
  codeRemoved: (name: string, position: number) => string;
  codeSubmit: string;
  codeSubmitNeedsAll: string;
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
  codeShareGaveUp: string;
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

export interface ResultCardMessages {
  number: (n: number) => string;
  score: (value: string, total: number) => string;
  scoreMiss: (total: number) => string;
  marks: string;
  hit: string;
  miss: string;
  dayProgress: (done: number, total: number) => string;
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
