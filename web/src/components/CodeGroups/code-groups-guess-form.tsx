import type { CodeGroupsSymbol } from "../../data/code-groups";
import type {  Messages  } from "../../i18n/catalog-types";

export const CODE_GUESS_FORM_ID = "code-guess-form";
export const CODE_SUBMIT_REASON_ID = "code-submit-reason";

export interface CodeGroupsGuessFormProps {
  symbols: readonly CodeGroupsSymbol[];
  nameByQid: ReadonlyMap<string, string>;
  selection: readonly string[];
  finished: boolean;
  messages: Messages;
  pickStatus: string;
  onPick: (qid: string) => void;
  onClearSlot: (index: number) => void;
  onSubmit: () => void;
  onRepeatKey: (event: KeyboardEvent) => void;
}

export function CodeGroupsSubmitButton({
  selection,
  messages,
  onRepeatKey,
}: Pick<CodeGroupsGuessFormProps, "selection" | "messages" | "onRepeatKey">) {
  const incomplete = !selection.every(Boolean);
  return (
    <button
      class="btn btn-primary"
      type="submit"
      form={CODE_GUESS_FORM_ID}
      disabled={incomplete}
      aria-describedby={incomplete ? CODE_SUBMIT_REASON_ID : undefined}
      onKeyDown={(event) => { if (event.key === "Enter") onRepeatKey(event); }}
    >
      {messages.codeSubmit}
    </button>
  );
}

export function CodeGroupsGuessForm({
  symbols,
  nameByQid,
  selection,
  finished,
  messages,
  pickStatus,
  onPick,
  onClearSlot,
  onSubmit,
  onRepeatKey,
}: CodeGroupsGuessFormProps) {
  const name = (qid: string) => nameByQid.get(qid) ?? qid;
  const next = finished ? -1 : selection.indexOf("");
  const slots = selection.map((qid, i) => ({ id: `slot-${i + 1}`, index: i, qid }));
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Enter nos botões das casas repete o envio pelo formulário; o onKeyDown só intercepta a repetição
    <form
      id={CODE_GUESS_FORM_ID}
      onKeyDown={(event) => { if (event.key === "Enter") onRepeatKey(event); }}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <fieldset disabled={finished} aria-describedby="code-pick-hint">
        <legend>{messages.codeYourGuess}</legend>
        <ol class="code-slots">
          {slots.map(({ id, index, qid }) => (
            <li key={id}>
              <button
                type="button"
                class={`code-slot${qid ? " is-filled" : ""}${index === next ? " is-next" : ""}`}
                aria-label={messages.codeSlotLabel(index + 1, qid ? name(qid) : null)}
                aria-disabled={qid ? undefined : "true"}
                disabled={finished}
                data-slot={index}
                onClick={() => onClearSlot(index)}
              >
                <span class="code-slot-number" aria-hidden="true">{index + 1}</span>
                <span class="code-slot-name" aria-hidden="true">{qid ? name(qid) : ""}</span>
              </button>
            </li>
          ))}
        </ol>
        <p id="code-pick-hint" class="code-pick-hint">{messages.codePickHint}</p>
        <div class="code-chips" role="group" aria-label={messages.codeGroupsLabel}>
          {symbols.map((symbol) => {
            const at = selection.indexOf(symbol.qid);
            return (
              <button
                key={symbol.qid}
                type="button"
                class="code-chip"
                aria-pressed={at !== -1}
                disabled={finished}
                data-qid={symbol.qid}
                onClick={() => onPick(symbol.qid)}
              >
                <span class="code-chip-name">{name(symbol.qid)}</span>
                <span class="code-chip-position" aria-hidden="true">{at === -1 ? "" : at + 1}</span>
              </button>
            );
          })}
        </div>
        <p class="visually-hidden" aria-live="polite" aria-atomic="true" data-testid="code-pick-status">
          {pickStatus}
        </p>
        <p id={CODE_SUBMIT_REASON_ID} hidden>{messages.codeSubmitNeedsAll}</p>
      </fieldset>
    </form>
  );
}
