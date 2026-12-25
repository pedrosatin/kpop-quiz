import type { Messages } from "../../i18n/catalog-types";

export function WikidataLink({ id, name, messages }: { id: string; name: string; messages: Messages }) {
  return (
    <a
      href={`https://www.wikidata.org/wiki/${id}`}
      target="_blank"
      rel="noreferrer"
      aria-label={messages.openWikidataNamed(name)}
    >
      {messages.wordSearch.evidenceWikidataId}
    </a>
  );
}
