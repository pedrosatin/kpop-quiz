export interface HyphenPart {
  text: string;
  keep: boolean;
}

const HYPHENATED_WORD = /[^\s]*[\p{L}\p{N}.]-[\p{L}\p{N}][^\s]*/gu;
const MAX_KEPT_LENGTH = 16;

export function hyphenParts(text: string): HyphenPart[] {
  const parts: HyphenPart[] = [];
  let last = 0;
  for (const match of text.matchAll(HYPHENATED_WORD)) {
    if (match[0].length > MAX_KEPT_LENGTH) continue;
    if (match.index > last) parts.push({ text: text.slice(last, match.index), keep: false });
    parts.push({ text: match[0], keep: true });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), keep: false });
  return parts;
}
