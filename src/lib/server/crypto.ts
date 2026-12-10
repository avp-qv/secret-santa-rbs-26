import "server-only";
import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from "node:crypto";
import { serverEnv } from "./env";

// Application-level encryption for pairing data. All of this runs in the app
// server; the master key lives in the server environment and never reaches the
// database or the browser.
//
// Sealed format: [format byte 0x01][12-byte IV][16-byte GCM tag][ciphertext]

const FORMAT_V1 = 0x01;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HKDF_SALT = "rbs-secret-santa-2026";

type Keys = { enc: Buffer; tag: Buffer; rateLimit: Buffer; version: number };
let cached: Keys | undefined;

function keys(): Keys {
  if (cached) return cached;
  const { SANTA_MASTER_KEY, SANTA_KEY_VERSION } = serverEnv();
  const master = Buffer.from(SANTA_MASTER_KEY, "base64");
  const derive = (info: string) => Buffer.from(hkdfSync("sha256", master, HKDF_SALT, info, 32));
  cached = {
    enc: derive(`enc-v${SANTA_KEY_VERSION}`),
    tag: derive(`tag-v${SANTA_KEY_VERSION}`),
    rateLimit: derive("rate-limit"),
    version: SANTA_KEY_VERSION,
  };
  return cached;
}

/**
 * Opaque rate-limit bucket name. Buckets are keyed by user id, username or IP;
 * hashing them keeps the table from becoming a readable activity log (e.g.
 * "user X spun at 10:02").
 */
export function rateLimitBucket(...parts: string[]): string {
  return createHmac("sha256", keys().rateLimit).update(parts.join("\x1f")).digest("base64url");
}

export function currentKeyVersion(): number {
  return keys().version;
}

/**
 * Lookup tag for an assignment row. "santa" and "child" tags for the same
 * person differ, and tags change with every generation, so rows cannot be
 * chained into a cycle or matched across generations without the key.
 */
export function assignmentTag(kind: "santa" | "child", generationId: string, userId: string): Buffer {
  return createHmac("sha256", keys().tag).update(`${kind}\x1f${generationId}\x1f${userId}`).digest();
}

/**
 * Stands in for a hint's sender. Domain-separated from assignment tags and
 * per generation, so a hint can't be matched to an assignment row, to another
 * generation or to a user id without the key.
 */
export function hintSenderTag(generationId: string, userId: string): Buffer {
  return createHmac("sha256", keys().tag).update(`hint\x1f${generationId}\x1f${userId}`).digest();
}

/** Binds a ciphertext to the exact row, field and row version it belongs to. */
export function assignmentAad(assignmentId: string, field: "santa" | "child", version: number): string {
  return `assignment\x1f${assignmentId}\x1f${field}\x1fv${version}`;
}

export function messageAad(messageId: string): string {
  return `message\x1f${messageId}`;
}

export function seal(plaintext: string, aad: string): Buffer {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", keys().enc, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return Buffer.concat([Buffer.from([FORMAT_V1]), iv, cipher.getAuthTag(), body]);
}

/** Throws a generic error on any failure; never echoes inputs. */
export function open(sealed: Uint8Array, aad: string, keyVersion: number): string {
  const k = keys();
  const buf = Buffer.from(sealed);
  if (keyVersion !== k.version || buf.length < 1 + IV_BYTES + TAG_BYTES || buf[0] !== FORMAT_V1) {
    throw new Error("Unable to decrypt record");
  }
  try {
    const iv = buf.subarray(1, 1 + IV_BYTES);
    const tag = buf.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES);
    const decipher = createDecipheriv("aes-256-gcm", k.enc, iv);
    decipher.setAAD(Buffer.from(aad, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(buf.subarray(1 + IV_BYTES + TAG_BYTES)), decipher.final()]).toString("utf8");
  } catch {
    throw new Error("Unable to decrypt record");
  }
}
