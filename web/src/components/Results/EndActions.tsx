import type { ComponentChildren } from "preact";
import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import type {  Messages, SeoRouteKey  } from "../../i18n/catalog-types";
import type { GameAnalyticsContext } from "../../lib/game-analytics";
import type { Locale } from "../../lib/quiz-types";
import { DailyNext } from "./DailyNext";
import { reportIssueUrl, type AnswerReport } from "./report-answer";
import { canUseNativeShare } from "./share-text";
import { useGameShareAction } from "./use-game-share-action";
import { useResultActionGuard } from "./use-result-action-guard";

/** Class of the lesser end actions: an `<a>` or `<button>` drawn as a link. */
export const END_ACTION_LINK = "end-actions-link";

/**
 * The share label every game shows: "Share result" when the browser has a
 * share sheet, "Copy result" when the result goes to the clipboard. It reads
 * `navigator` after mounting, so the server render and hydration agree.
 */
export function useShareLabel(messages: Messages): string {
  const [canShare, setCanShare] = useState(false);
  useEffect(() => {
    setCanShare(canUseNativeShare());
  }, []);
  return canShare ? messages.share : messages.copyResult;
}

export interface EndActionsProps {
  locale: Locale;
  messages: Messages;
  shareText: string;
  analytics: GameAnalyticsContext;
  /** The board behind "Is this answer wrong?": game, day, id and source revisions. */
  report?: AnswerReport | undefined;
  /**
   * The daily game this result closes: the countdown and "Next: <game>" come
   * second. Omitted outside the day (archive day, free play, general quiz).
   */
  daily?: { game: SeoRouteKey; referenceDate?: string | null | undefined } | undefined;
  /** Second action when there is no next daily game, as a `btn btn-secondary`. */
  secondary?: ComponentChildren;
  /** Everything else (source, play again, archive), drawn with `END_ACTION_LINK`. */
  links?: ComponentChildren;
  /** Ignores activation right after the result replaces the in-game controls. */
  guard?: boolean;
  /**
   * Announces copy and failure in a live region of its own. Games that
   * announce in their action bar pass `onCopied` and `onShareFailed` instead.
   */
  announce?: boolean;
  onCopied?: (() => void) | undefined;
  onShareFailed?: (() => void) | undefined;
  /** Rows of the manual-copy box shown when sharing fails. */
  fallbackRows?: number;
}

/**
 * End-of-game actions, the same in every game: share as the primary button,
 * "Next: <game>" (or `secondary`) as the second, and the rest as links. When
 * neither the share sheet nor the clipboard takes the result, the text opens
 * in a box for manual copy.
 */
export function EndActions({
  locale,
  messages,
  shareText,
  analytics,
  report,
  daily,
  secondary,
  links,
  guard = false,
  announce = false,
  onCopied,
  onShareFailed,
  fallbackRows = 4,
}: EndActionsProps) {
  const shareLabel = useShareLabel(messages);
  const shareTextId = useId();
  const shareFailedId = useId();
  const reportNoteId = useId();
  const reportHref = useMemo(() => (report ? reportIssueUrl(report, locale, messages) : null), [report, locale, messages]);
  const fallback = useRef<HTMLDivElement>(null);
  const notes = useRef(0);
  const [note, setNote] = useState<{ kind: "copied" | "shareFailed"; n: number } | null>(null);
  const { guarded, ignoreRepeat } = useResultActionGuard();
  const { copied, shareFailed, handleShare } = useGameShareAction({
    analytics,
    onCopied: () => {
      if (announce) setNote({ kind: "copied", n: ++notes.current });
      onCopied?.();
    },
    onShareFailed: () => {
      if (announce) setNote({ kind: "shareFailed", n: ++notes.current });
      onShareFailed?.();
    },
  });

  useEffect(() => {
    if (shareFailed) fallback.current?.scrollIntoView?.({ block: "nearest" });
  }, [shareFailed]);

  const share = () => {
    void handleShare(shareText);
  };

  return (
    <div class="end-actions" data-testid="end-actions">
      <div class="end-actions-main">
        <button
          type="button"
          class="btn btn-primary end-actions-share"
          data-testid="end-actions-share"
          {...(guard ? { onKeyDown: ignoreRepeat, onClick: guarded(share) } : { onClick: share })}
        >
          {copied ? <span class="share-label" data-copied="" data-reduced-motion="fade">{messages.copiedToClipboard}</span> : shareLabel}
        </button>
        {daily ? null : secondary}
      </div>
      {daily ? (
        <DailyNext
          game={daily.game}
          locale={locale}
          shareText={shareText}
          referenceDate={daily.referenceDate ?? undefined}
        />
      ) : null}
      {links ? <div class="end-actions-links">{links}</div> : null}
      {reportHref ? (
        <p class="end-actions-report">
          <a
            class={END_ACTION_LINK}
            href={reportHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="end-actions-report"
            aria-describedby={reportNoteId}
          >
            {messages.reportAnswer.link}
          </a>
          <span id={reportNoteId} class="end-actions-report-note">{messages.reportAnswer.notice}</span>
        </p>
      ) : null}
      {shareFailed ? (
        <div ref={fallback} class="end-actions-fallback">
          <p id={shareFailedId}>{messages.shareFailed}</p>
          <textarea
            id={shareTextId}
            class="share-preview"
            readOnly
            rows={fallbackRows}
            value={shareText}
            aria-label={messages.shareTextLabel}
            aria-describedby={shareFailedId}
            onFocus={(event) => (event.currentTarget as HTMLTextAreaElement).select()}
            onClick={(event) => (event.currentTarget as HTMLTextAreaElement).select()}
          />
        </div>
      ) : null}
      {announce ? (
        <div class="visually-hidden" role="status" aria-live="polite" aria-atomic="true">
          {note ? <p key={note.n}>{note.kind === "copied" ? messages.copiedToClipboard : messages.shareFailed}</p> : null}
        </div>
      ) : null}
    </div>
  );
}
