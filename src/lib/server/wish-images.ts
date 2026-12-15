import "server-only";
import { randomUUID } from "node:crypto";
import { IMAGE_EXT, MAX_IMAGE_BYTES, MAX_IMAGES, sniffImageType, type ImageType } from "../wish-image";
import { logUnexpected, UserError } from "./errors";
import { deleteObject, getObject, putObject } from "./storage";

export type StoredImage = { key: string; type: ImageType };

const KEY_RE = /^wishes\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(webp|jpg)$/;

/**
 * The picture's address in the app. Only the random part of the key appears,
 * never the item or its owner.
 */
export function wishImagePath(key: string | null): string | null {
  const m = key ? KEY_RE.exec(key) : null;
  return m ? `/wish-image/${m[1]}.${m[2]}` : null;
}

/** The storage key for a /wish-image/<name> path segment, or null. */
export function keyFromImageName(name: string): string | null {
  const key = `wishes/${name}`;
  return KEY_RE.test(key) ? key : null;
}

export type ImageUpload = { bytes: Uint8Array; type: ImageType };

/** A picture from a form: null when none was chosen. Checks size and the real type of the bytes. */
export async function readImageUpload(value: unknown): Promise<ImageUpload | null> {
  if (!(value instanceof Blob) || value.size === 0) return null;
  if (value.size > MAX_IMAGE_BYTES) throw new UserError("That picture is still too big. Please try a different one.");
  const bytes = new Uint8Array(await value.arrayBuffer());
  const type = sniffImageType(bytes);
  if (!type) throw new UserError("That file isn't a picture we can use. Please pick a photo.");
  return { bytes, type };
}

/** Every picture chosen in a form (empty file fields are skipped). */
export async function readImageUploads(values: unknown[]): Promise<ImageUpload[]> {
  const chosen = values.filter((v) => v instanceof Blob && v.size > 0);
  if (chosen.length > MAX_IMAGES) throw new UserError(`Add up to ${MAX_IMAGES} pictures per wish.`);
  const out: ImageUpload[] = [];
  for (const v of chosen) out.push((await readImageUpload(v))!);
  return out;
}

export async function storeImage(image: { bytes: Uint8Array; type: ImageType }, folder: "wishes" | "thanks" = "wishes"): Promise<StoredImage> {
  const key = `${folder}/${randomUUID()}.${IMAGE_EXT[image.type]}`;
  await putObject(key, image.bytes, image.type);
  return { key, type: image.type };
}

export async function loadImage(key: string): Promise<Uint8Array> {
  return getObject(key);
}

/**
 * Best effort: a picture that's no longer referenced is only wasted space, so a
 * failed delete is logged (without the key) rather than failing the request.
 */
export async function discardImages(keys: (string | null | undefined)[]): Promise<void> {
  await Promise.all(
    keys.filter((k): k is string => !!k).map((k) => deleteObject(k).catch((err: unknown) => void logUnexpected("wish-image.delete", err))),
  );
}

/** The picture inlined into the page (used on My Mission, so no request ever names the Child's picture). */
export async function imageDataUri(key: string | null, type: string | null): Promise<string | null> {
  if (!key || !type) return null;
  try {
    return `data:${type};base64,${Buffer.from(await loadImage(key)).toString("base64")}`;
  } catch (err) {
    logUnexpected("wish-image.inline", err);
    return null;
  }
}
