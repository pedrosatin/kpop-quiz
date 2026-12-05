import { hyphenParts } from "../lib/no-break-hyphen";

export function NoBreakHyphen({ text }: { text: string }) {
  return (
    <>
      {hyphenParts(text).map((part, index) =>
        part.keep ? <span key={index} class="no-break">{part.text}</span> : part.text,
      )}
    </>
  );
}
