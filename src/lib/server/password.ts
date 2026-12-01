import "server-only";
import { argon2, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

// Argon2id via Node's built-in implementation (Node >= 24.7), OWASP baseline
// parameters. Stored in the standard PHC string format.
const PARAMS = { memory: 19456, passes: 2, parallelism: 1, tagLength: 32 } as const;

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;

function argon2id(password: string, nonce: Buffer, p: { memory: number; passes: number; parallelism: number; tagLength: number }) {
  return new Promise<Buffer>((resolve, reject) =>
    argon2("argon2id", { message: password.normalize("NFKC"), nonce, ...p }, (err, key) =>
      err ? reject(err) : resolve(key),
    ),
  );
}

const b64 = (b: Buffer) => b.toString("base64").replace(/=+$/, "");

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await argon2id(password, salt, PARAMS);
  return `$argon2id$v=19$m=${PARAMS.memory},t=${PARAMS.passes},p=${PARAMS.parallelism}$${b64(salt)}$${b64(hash)}`;
}

const PHC = /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/;

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const m = PHC.exec(stored);
  if (!m) return false;
  const expected = Buffer.from(m[5], "base64");
  const actual = await argon2id(password, Buffer.from(m[4], "base64"), {
    memory: Number(m[1]),
    passes: Number(m[2]),
    parallelism: Number(m[3]),
    tagLength: expected.length,
  });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// Verified against when the username does not exist, so a miss costs the same
// time as a wrong password and usernames cannot be probed by timing.
let dummyHash: Promise<string> | undefined;
export function dummyPasswordHash(): Promise<string> {
  dummyHash ??= hashPassword(randomBytes(16).toString("hex"));
  return dummyHash;
}

/** Returns an error message, or null if the new password is acceptable. */
export function checkNewPassword(password: string, username: string): string | null {
  if (password.length < PASSWORD_MIN) return `Password must be at least ${PASSWORD_MIN} characters.`;
  if (password.length > PASSWORD_MAX) return `Password must be at most ${PASSWORD_MAX} characters.`;
  if (password.toLowerCase().includes(username.toLowerCase())) return "Password must not contain your username.";
  if (isCommonPassword(password)) return "That password is too easy to guess. Try a few unrelated words.";
  return null;
}

// Words people build weak passwords from; checked after stripping digits and symbols.
const COMMON_BASES = new Set([
  "password", "passw", "qwerty", "qwertyuiop", "asdfgh", "asdfghjkl", "zxcvbn", "welcome", "letmein", "iloveyou",
  "admin", "administrator", "login", "secret", "changeme", "default", "abc", "abcdef", "monkey", "dragon", "master",
  "football", "cricket", "india", "qvantel", "rbs", "santa", "secretsanta", "christmas", "xmas", "reindeer", "snowman",
]);

function isCommonPassword(password: string): boolean {
  const lower = password.toLowerCase();
  if (/^(.)\1+$/.test(lower)) return true;
  if ("0123456789".includes(lower) || "9876543210".includes(lower)) return true;
  const letters = lower.replace(/[^a-z]/g, "");
  return password.length < 14 && COMMON_BASES.has(letters);
}

// No 0/o, 1/l/i: temporary passwords are read out or copied by hand.
const TEMP_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/** e.g. "k7mq-2xpv-9tdh-3nwe" (~79 bits). */
export function generateTempPassword(): string {
  const group = () => Array.from({ length: 4 }, () => TEMP_ALPHABET[randomInt(TEMP_ALPHABET.length)]).join("");
  return [group(), group(), group(), group()].join("-");
}
