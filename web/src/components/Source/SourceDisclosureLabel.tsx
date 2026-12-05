import type { Messages } from "../../i18n/catalog-types";

export function SourceDisclosureLabel({ messages }: { messages: Messages }) {
  return (
    <>
      <span class="source-label-closed">{messages.viewSource}</span>
      <span class="source-label-open">{messages.hideSource}</span>
    </>
  );
}
