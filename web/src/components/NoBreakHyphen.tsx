import { hyphenParts } from "../lib/no-break-hyphen";

export function NoBreakHyphen({ text }: { text: string }) {
  let offset = 0;
  return (
    <>
      {hyphenParts(text).map((part) => {
        const start = offset;
        offset += part.text.length;
        return part.keep ? <span key={`${start}:${part.text}`} class="no-break">{part.text}</span> : part.text;
      })}
    </>
  );
}
