// @mentions in hints and comments. Text is stored exactly as typed ("@rahul");
// the board shows known usernames as name chips. Shared by server and client.

const MENTION_RE = /@([a-z0-9][a-z0-9._-]{2,31})/gi;
const WORD_CHAR = /[\p{L}\p{N}_]/u;

export type MentionPart = { text: string } | { username: string };

/**
 * Splits text into plain runs and mentions of known usernames (matched without
 * case). An "@" right after a letter or digit (an email address) is not a
 * mention, and trailing ".", "-" or "_" fall back to plain text, so "@sai." is
 * a mention of sai followed by a full stop.
 */
export function splitMentions(text: string, isKnown: (username: string) => boolean): MentionPart[] {
  const parts: MentionPart[] = [];
  let last = 0;
  for (const m of text.matchAll(MENTION_RE)) {
    const at = m.index;
    if (at > 0 && WORD_CHAR.test(text[at - 1])) continue;
    let name = m[1].toLowerCase();
    while (name.length > 3 && !isKnown(name) && /[._-]$/.test(name)) name = name.slice(0, -1);
    if (!isKnown(name)) continue;
    if (at > last) parts.push({ text: text.slice(last, at) });
    parts.push({ username: name });
    last = at + 1 + name.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}

/** The distinct known usernames a text mentions, in order. */
export function mentionedUsernames(text: string, isKnown: (username: string) => boolean): string[] {
  const out: string[] = [];
  for (const p of splitMentions(text, isKnown)) if ("username" in p && !out.includes(p.username)) out.push(p.username);
  return out;
}

/**
 * The mention being typed at the caret, if any: "@" at the start or after a
 * space or bracket, followed by up to 32 username characters. `start` is the
 * index of the "@".
 */
export function mentionAtCaret(text: string, caret: number): { start: number; query: string } | null {
  const before = text.slice(0, caret);
  const m = /(^|[\s([{"'“])@([a-z0-9._-]{0,32})$/i.exec(before);
  if (!m) return null;
  return { start: caret - m[2].length - 1, query: m[2].toLowerCase() };
}
