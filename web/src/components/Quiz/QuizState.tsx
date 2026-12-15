export interface QuizStateProps {
  label?: string | undefined;
  message?: string | undefined;
  busy?: boolean | undefined;
  action?: string | undefined;
  actionLabel?: string | undefined;
  onAction?: (() => void) | undefined;
  /** The quiz keeps the 64rem card in every state; other games keep 42rem. */
  wide?: boolean | undefined;
  /**
   * Marks a state that replaces the game because its daily artifact could not
   * be loaded: "missing" when the day was published without it, "invalid"
   * otherwise. The page tests tell an absent artifact from a broken one by it.
   */
  errorKind?: "missing" | "invalid" | undefined;
  className?: string | undefined;
}

export function QuizState({
  label,
  message,
  busy = false,
  action,
  actionLabel,
  onAction,
  wide = false,
  errorKind,
  className,
}: QuizStateProps) {
  const content = message ?? label;
  const buttonLabel = actionLabel ?? action;
  return (
    <section
      id="quiz"
      tabIndex={-1}
      class={[wide ? "game-card game-card--wide state" : "game-card state", className].filter(Boolean).join(" ")}
      aria-live="polite"
      aria-busy={busy}
      data-testid={errorKind ? "game-missing" : undefined}
      data-error-kind={errorKind}
    >
      {busy && <span class="loader" aria-hidden="true" />}
      {content && <p>{content}</p>}
      {buttonLabel && (
        <button class="btn btn-primary" type="button" onClick={onAction} data-testid={errorKind ? "game-retry" : undefined}>
          {buttonLabel}
        </button>
      )}
    </section>
  );
}
