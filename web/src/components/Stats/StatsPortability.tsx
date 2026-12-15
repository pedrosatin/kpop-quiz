import { useEffect, useRef, useState } from "preact/hooks";
import type { Ref } from "preact";
import type { Locale } from "../../lib/quiz-types";
import { getMessages } from "../../i18n/registry";
import type { Messages } from "../../i18n/catalog-types";
import { formatCalendarDate } from "../../lib/format-date";
import { trapTabFocus } from "../../lib/focus-trap";
import {
  applyPlayerStatsFile,
  exportPlayerStatsJson,
  loadPlayerStats,
  parsePlayerStatsJson,
  resetPlayerStats,
  type OverallStats,
  type PlayerStats,
  type PlayerStatsFile,
} from "../../lib/player-stats";

export interface StatsPortabilityProps {
  locale: Locale;
  onStatsChange: (stats: PlayerStats) => void;
}

interface PendingImport {
  file: PlayerStatsFile;
  local: PlayerStats;
}

function formatExportedAt(exportedAt: string, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "pt-BR" ? "pt-BR" : "en-US", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(new Date(exportedAt));
}

function ImportComparison({
  local,
  file,
  locale,
  messages,
}: {
  local: OverallStats;
  file: OverallStats;
  locale: Locale;
  messages: Messages;
}) {
  const lastPlayed = (stats: OverallStats) =>
    stats.lastPlayedDate ? formatCalendarDate(stats.lastPlayedDate, locale) : messages.statsLastPlayedNone;
  const rows: Array<[string, string | number, string | number]> = [
    [messages.statsPlayed, local.played, file.played],
    [messages.statsWon, local.won, file.won],
    [messages.statsCurrentStreak, local.currentStreak, file.currentStreak],
    [messages.statsMaxStreak, local.maxStreak, file.maxStreak],
    [messages.statsLastPlayed, lastPlayed(local), lastPlayed(file)],
  ];
  return (
    <table class="stats-import-table">
      <caption>{messages.statsImportTotals}</caption>
      <thead>
        <tr>
          <td aria-hidden="true" />
          <th scope="col">{messages.statsImportLocalColumn}</th>
          <th scope="col">{messages.statsImportFileColumn}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, localValue, fileValue]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{localValue}</td>
            <td>{fileValue}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ImportConfirmDialog({
  pending,
  locale,
  messages,
  onConfirm,
  onCancel,
}: {
  pending: PendingImport;
  locale: Locale;
  messages: Messages;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onCancel();
      return;
    }
    trapTabFocus(e, dialogRef.current);
  };

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- alertdialog trata Escape/Tab
    <div
      id="stats-import-confirm"
      class="stats-reset-confirm stats-import-confirm"
      role="alertdialog"
      aria-labelledby="stats-import-confirm-title"
      aria-describedby="stats-import-confirm-date stats-import-confirm-warning"
      ref={dialogRef}
      onKeyDown={onKeyDown}
    >
      <p id="stats-import-confirm-title" class="stats-import-confirm-title">
        {messages.statsImportConfirmTitle}
      </p>
      <p id="stats-import-confirm-date">
        {pending.file.exportedAt
          ? messages.statsImportExportedAt(formatExportedAt(pending.file.exportedAt, locale))
          : messages.statsImportExportedAtUnknown}
      </p>
      <ImportComparison
        local={pending.local.overall}
        file={pending.file.stats.overall}
        locale={locale}
        messages={messages}
      />
      <p id="stats-import-confirm-warning">{messages.statsImportConfirmWarning}</p>
      <div class="stats-confirm-actions" role="group" aria-labelledby="stats-import-confirm-title">
        <button type="button" class="btn btn-ghost btn-sm" onClick={onConfirm}>
          {messages.statsImportConfirmAction}
        </button>
        <button type="button" class="btn btn-ghost btn-sm" ref={cancelRef} onClick={onCancel}>
          {messages.statsCancel}
        </button>
      </div>
    </div>
  );
}

function ResetConfirm({
  messages,
  onConfirm,
  onCancel,
}: {
  messages: Messages;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      onCancel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);
  return (
    <div id="stats-reset-confirm" class="stats-reset-confirm">
      <p id="stats-reset-confirm-text">{messages.statsResetConfirm}</p>
      <div class="stats-confirm-actions" role="group" aria-labelledby="stats-reset-confirm-text">
        <button type="button" class="btn btn-ghost btn-sm" onClick={onConfirm}>
          {messages.statsConfirm}
        </button>
        <button type="button" class="btn btn-ghost btn-sm" ref={cancelRef} onClick={onCancel}>
          {messages.statsCancel}
        </button>
      </div>
    </div>
  );
}

function PortabilityActions({
  messages,
  confirmingReset,
  importButtonRef,
  resetButtonRef,
  fileInputRef,
  onImportClick,
  onFileChange,
  onResetClick,
}: {
  messages: Messages;
  confirmingReset: boolean;
  importButtonRef: Ref<HTMLButtonElement>;
  resetButtonRef: Ref<HTMLButtonElement>;
  fileInputRef: Ref<HTMLInputElement>;
  onImportClick: () => void;
  onFileChange: (e: Event) => void;
  onResetClick: () => void;
}) {
  return (
    <div class="stats-portability-actions">
      <button type="button" class="btn btn-ghost btn-sm" onClick={handleExport}>
        {messages.statsExport}
      </button>
      <button type="button" class="btn btn-ghost btn-sm" ref={importButtonRef} onClick={onImportClick}>
        {messages.statsImport}
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json"
        class="visually-hidden"
        tabindex={-1}
        aria-label={messages.statsImport}
        onChange={onFileChange}
      />
      <button
        type="button"
        class="btn btn-ghost btn-sm"
        ref={resetButtonRef}
        aria-expanded={confirmingReset}
        aria-controls="stats-reset-confirm"
        onClick={onResetClick}
      >
        {messages.statsReset}
      </button>
    </div>
  );
}


function readStatsFile(opts: {
  input: HTMLInputElement;
  messages: Messages;
  notify: (message: string) => void;
  onSuccess: (pending: PendingImport) => void;
  onFailure: () => void;
}) {
  const { input, messages, notify, onSuccess, onFailure } = opts;
  const file = input.files?.[0];
  if (!file) return;
  const handleReadError = () => {
    notify(messages.statsImportError);
    input.value = "";
  };
  const reader = new FileReader();
  reader.onload = () => {
    const result = parsePlayerStatsJson(String(reader.result ?? ""));
    if (result.success) {
      onSuccess({ file: result.file, local: loadPlayerStats() });
    } else {
      onFailure();
      notify(messages.statsImportError);
    }
    input.value = "";
  };
  reader.onerror = handleReadError;
  reader.onabort = handleReadError;
  reader.readAsText(file);
}

const handleExport = () => {
  const json = exportPlayerStatsJson();
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "kpop-quiz-stats.json";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
};

export function StatsPortability({ locale, onStatsChange }: StatsPortabilityProps) {
  const messages = getMessages(locale);
  const [statusMessage, setStatusMessage] = useState("");
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [pendingImport, setPendingImport] = useState<PendingImport | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const importButtonRef = useRef<HTMLButtonElement>(null);
  const resetButtonRef = useRef<HTMLButtonElement>(null);
  const notify = (message: string) => setStatusMessage(message);
  const focusImport = () => importButtonRef.current?.focus();
  const focusReset = () => resetButtonRef.current?.focus();

  const handleFileChange = (e: Event) => {
    const input = e.currentTarget;
    if (!(input instanceof HTMLInputElement)) return;
    readStatsFile({
      input,
      messages,
      notify,
      onSuccess: (pending) => {
        setConfirmingReset(false);
        notify("");
        setPendingImport(pending);
      },
      onFailure: () => setPendingImport(null),
    });
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    const result = applyPlayerStatsFile(pendingImport.file);
    setPendingImport(null);
    notify(result.success ? messages.statsImportSuccess : messages.statsImportError);
    if (result.success) onStatsChange(loadPlayerStats());
    focusImport();
  };

  const handleConfirmReset = () => {
    resetPlayerStats();
    onStatsChange(loadPlayerStats());
    setConfirmingReset(false);
    notify(messages.statsResetSuccess);
    focusReset();
  };

  return (
    <div class="stats-portability">
      <PortabilityActions
        messages={messages}
        confirmingReset={confirmingReset}
        importButtonRef={importButtonRef}
        resetButtonRef={resetButtonRef}
        fileInputRef={fileInputRef}
        onImportClick={() => fileInputRef.current?.click()}
        onFileChange={handleFileChange}
        onResetClick={() => { setPendingImport(null); setConfirmingReset(true); }}
      />
      {confirmingReset && (
        <ResetConfirm
          messages={messages}
          onConfirm={handleConfirmReset}
          onCancel={() => { setConfirmingReset(false); focusReset(); }}
        />
      )}
      {pendingImport && (
        <ImportConfirmDialog
          pending={pendingImport}
          locale={locale}
          messages={messages}
          onConfirm={handleConfirmImport}
          onCancel={() => { setPendingImport(null); focusImport(); }}
        />
      )}
      <p role="status" aria-live="polite" aria-atomic="true" class="stats-portability-message">
        {statusMessage}
      </p>
    </div>
  );
}


