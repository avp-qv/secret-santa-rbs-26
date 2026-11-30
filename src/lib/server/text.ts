import "server-only";

/**
 * Normalises user-entered single-line text: drops invisible format characters
 * (zero-width, bidi overrides that could spoof surrounding text), turns control
 * characters and runs of whitespace into single spaces, and trims.
 */
export function singleLine(s: string): string {
  return s.normalize("NFC").replace(/\p{Cf}/gu, "").replace(/[\p{Cc}\s]+/gu, " ").trim();
}

/**
 * Like `singleLine`, but keeps line breaks (at most one blank line in a row)
 * for messages. Tabs and other control characters become spaces.
 */
export function multiLine(s: string): string {
  return s
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(/\p{Cf}/gu, "")
    .replace(/\p{Cc}|\s/gu, (c) => (c === "\n" ? c : " "))
    .split("\n")
    .map((line) => line.replace(/ +/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
