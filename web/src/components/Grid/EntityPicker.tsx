import { ResultMarkIcon } from "../Results/ResultMarkIcon";
import { useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import type { CandidateEntity, Locale } from "../../lib/quiz-types";
import { buildLocalizedDisplayNames } from "../../lib/display-name";
import type {  Messages  } from "../../i18n/catalog-types";
import { buildCandidateIndex, namedMatchIndex, searchCandidates } from "./candidate-search";

export interface EntityPickerProps {
  candidatePool: CandidateEntity[];
  usedEntityIds: Set<string>;
  /** Groups already refused in this cell; picking one again costs nothing. */
  triedEntityIds?: Set<string> | undefined;
  uniquenessError?: string | null | undefined;
  rowLabel?: string | undefined;
  colLabel?: string | undefined;
  onSelectCandidate: (candidate: CandidateEntity) => void;
  onClose: () => void;
  locale: Locale;
  messages: Messages;
}

export function EntityPicker({
  candidatePool,
  usedEntityIds,
  triedEntityIds,
  uniquenessError,
  rowLabel,
  colLabel,
  onSelectCandidate,
  onClose,
  locale,
  messages,
}: EntityPickerProps) {
  const [query, setQuery] = useState("");
  const [navIndex, setNavIndex] = useState<number | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const listboxId = useId();

  const dialogRef = useRef<HTMLDivElement>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    const backdrop = backdropRef.current;
    if (!vv || !backdrop) return;
    const fit = () => {
      backdrop.style.setProperty("--picker-vv-top", `${vv.offsetTop}px`);
      backdrop.style.setProperty("--picker-vv-height", `${vv.height}px`);
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
    };
  }, []);

  const displayNames = useMemo(
    () => buildLocalizedDisplayNames(candidatePool, locale),
    [candidatePool, locale],
  );

  const searchIndex = useMemo(
    () => buildCandidateIndex(candidatePool, locale, displayNames),
    [candidatePool, locale, displayNames],
  );

  const filtered = useMemo(() => searchCandidates(searchIndex, query), [searchIndex, query]);

  const activeIndex = navIndex ?? namedMatchIndex(filtered, query);
  const activeCandidate = activeIndex >= 0 ? filtered[activeIndex]?.candidate : undefined;
  const activeOptionId = activeCandidate ? `candidate-opt-${activeCandidate.id}` : undefined;

  useEffect(() => {
    if (!activeOptionId) return;
    const option = listRef.current?.querySelector<HTMLElement>(`[id="${activeOptionId}"]`);
    option?.scrollIntoView?.({ block: "nearest" });
  }, [activeOptionId]);

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    } else if (e.key === "Tab") {
      trapTab(e, dialogRef.current);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setNavIndex(movedIndex(e.key, activeIndex, filtered.length));
    } else if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      if (!e.repeat && activeCandidate) onSelectCandidate(activeCandidate);
    }
  };

  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Escape já fecha o diálogo pelo teclado; o clique no fundo é atalho de mouse
    <div
      ref={backdropRef}
      class="modal-backdrop grid-picker-backdrop"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div /* oxlint-disable-line jsx-a11y/no-noninteractive-element-interactions -- o diálogo delega ao contêiner as setas, Enter e Escape vindos do campo e dos botões internos */
        ref={dialogRef}
        class="modal-card grid-picker"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={handleKeyDown}
      >
        <div class="modal-header">
          <div>
            <h2 id={titleId} class="modal-title">
              {messages.gridPickerTitle}
            </h2>
            {rowLabel && colLabel && (
              <p class="modal-subtitle">
                {messages.gridPickerCriteria(rowLabel, colLabel)}
              </p>
            )}
          </div>
          <button
            type="button"
            class="btn btn-ghost btn-icon modal-close"
            onClick={onClose}
            aria-label={messages.gridClosePicker}
          >
            <ResultMarkIcon correct={false} />
          </button>
        </div>

        <div class="picker-alert-region">
          {uniquenessError && (
            <div class="alert-error" role="alert">
              <p>
                <strong>{uniquenessError}</strong>: {messages.gridAlreadyUsedError}
              </p>
            </div>
          )}
        </div>

        <div>
          <label for="picker-search-input" class="visually-hidden">
            {messages.gridPickerSearchLabel}
          </label>
          <input
            id="picker-search-input"
            ref={inputRef}
            type="search"
            class="text-input"
            value={query}
            onInput={(e) => {
              setQuery((e.target as HTMLInputElement).value);
              setNavIndex(null);
            }}
            placeholder={messages.gridPickerSearchPlaceholder}
            autocomplete="off"
            enterkeyhint="search"
            autocapitalize="none"
            autoCorrect="off"
            spellcheck={false}
            role="combobox"
            aria-expanded="true"
            aria-autocomplete="list"
            aria-controls={listboxId}
            aria-activedescendant={activeOptionId}
          />
        </div>

        <div class="visually-hidden" aria-live="polite" aria-atomic="true">
          {messages.gridPickerResultsCount(filtered.length)}
        </div>

        <ul
          ref={listRef}
          id={listboxId}
          class="picker-candidate-list"
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role -- combobox com listbox: o foco fica no campo e aria-activedescendant aponta a opção
          role="listbox"
          aria-label={messages.gridPickerTitle}
        >
          {filtered.length === 0 ? (
            <li class="picker-no-matches text-muted">{messages.gridPickerNoMatches}</li>
          ) : (
            filtered.map(({ candidate, alias }, idx) => (
              <CandidateOption
                key={candidate.id}
                candidate={candidate}
                name={displayNames.get(candidate.id) || candidate.canonical_name}
                alias={alias}
                active={idx === activeIndex}
                badge={candidateBadge(candidate.id, usedEntityIds, triedEntityIds, messages)}
                onSelect={onSelectCandidate}
              />
            ))
          )}
        </ul>
      </div>
    </div>
  );
}

function CandidateOption({
  candidate,
  name,
  alias,
  active,
  badge,
  onSelect,
}: {
  candidate: CandidateEntity;
  name: string;
  alias: string | null;
  active: boolean;
  badge: string | null;
  onSelect: (candidate: CandidateEntity) => void;
}) {
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- a opção é acionada por Enter no campo via aria-activedescendant; o clique é só para mouse
    <li
      id={`candidate-opt-${candidate.id}`}
      class={`picker-candidate-item ${active ? "active" : ""} ${badge ? "used" : ""}`}
      // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-to-interactive-role -- opção do listbox gerenciada por aria-activedescendant
      role="option"
      aria-selected={active}
      aria-disabled={badge !== null}
      onClick={() => onSelect(candidate)}
    >
      {alias ? (
        <span class="candidate-label">
          <span class="candidate-name">{name}</span>
          <span class="candidate-alias">{alias}</span>
        </span>
      ) : (
        name
      )}
      {badge && <span class="badge">{badge}</span>}
    </li>
  );
}

function candidateBadge(
  id: string,
  used: Set<string>,
  tried: Set<string> | undefined,
  messages: Messages,
): string | null {
  if (used.has(id)) return messages.gridAlreadyUsedBadge;
  if (tried?.has(id)) return messages.gridTriedHereBadge;
  return null;
}

function movedIndex(key: "ArrowDown" | "ArrowUp", active: number, count: number): number {
  return key === "ArrowDown" ? Math.min(active + 1, count - 1) : Math.max(active - 1, 0);
}

function trapTab(e: KeyboardEvent, dialog: HTMLElement | null) {
  const focusables = [
    ...(dialog?.querySelectorAll<HTMLElement>("button, input, [href], [tabindex]:not([tabindex='-1'])") ?? []),
  ].filter((el) => !el.hasAttribute("disabled"));
  const [first] = focusables;
  const last = focusables.at(-1);
  if (!first || !last) return;
  const active = document.activeElement;
  const outside = !dialog?.contains(active);
  if (e.shiftKey && (active === first || outside)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || outside)) {
    e.preventDefault();
    first.focus();
  }
}
