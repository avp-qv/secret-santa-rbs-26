// Wish pictures (client-safe: the browser shrinks to these limits and the
// server checks them again).

/** Hard limit on a stored picture. The browser aims a little under it. */
export const MAX_IMAGE_BYTES = 30 * 1024;
/** Longest side of a stored picture, in pixels. */
export const MAX_IMAGE_SIDE = 720;
/** Biggest original we'll try to shrink in the browser. */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

export type ImageType = "image/webp" | "image/jpeg";

export const IMAGE_EXT: Record<ImageType, string> = { "image/webp": "webp", "image/jpeg": "jpg" };

/** The real type of the bytes (by their signature), or null if it isn't a WebP or JPEG. */
export function sniffImageType(bytes: Uint8Array): ImageType | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  return null;
}

/** Pictures per wish. */
export const MAX_IMAGES = 3;

/** Pictures per thank-you note. */
export const MAX_THANKS_IMAGES = 2;
