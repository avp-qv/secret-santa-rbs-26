// Shop links on wishlist items (client-safe: the server validates with these
// and the pages use them to render short, clickable labels).

export const MAX_LINKS = 3;
export const MAX_LINK_LENGTH = 2000;
export const MAX_NOTE = 500;

/**
 * Turns what someone pasted into a clean https/http URL, or null if it isn't
 * one. A missing scheme ("www.nike.com/…") gets https. Credentials in the URL
 * are refused, since "https://amazon.in@evil.example" would look like Amazon.
 */
export function normaliseLink(raw: string): string | null {
  const s = raw.trim();
  if (!s || s.length > MAX_LINK_LENGTH || /\s/.test(s)) return null;
  let url: URL;
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  if (url.username || url.password || !url.hostname.includes(".")) return null;
  return url.href;
}

/** The short text shown for a link: its site name, e.g. "amazon.in". */
export function linkLabel(href: string): string {
  try {
    return new URL(href).hostname.replace(/^www\./, "");
  } catch {
    return "link";
  }
}

export type TextPart = { text: string } | { href: string };

const URL_IN_TEXT = /https?:\/\/[^\s<>"]+/gi;

/**
 * Splits free text into plain parts and links, so long URLs pasted into a
 * wish's text show as short links too. Trailing punctuation stays text.
 */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_IN_TEXT)) {
    const raw = m[0].replace(/[.,;:!?)\]}'*]+$/, "");
    const href = normaliseLink(raw);
    if (!href) continue;
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ href });
    last = m.index + raw.length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
