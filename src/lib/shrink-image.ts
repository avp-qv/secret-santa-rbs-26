// Shrinks a photo in the browser before upload: at most MAX_IMAGE_SIDE pixels
// on the longest side and under MAX_IMAGE_BYTES, as WebP (JPEG where the
// browser can't write WebP). Re-drawing also drops EXIF data such as GPS.

import { MAX_IMAGE_BYTES, MAX_IMAGE_SIDE, MAX_SOURCE_BYTES, type ImageType } from "./wish-image";

export class ShrinkError extends Error {}

// Aim a little under the server's limit.
const TARGET = MAX_IMAGE_BYTES - 1024;
const QUALITIES = [0.86, 0.78, 0.7, 0.62, 0.54, 0.46, 0.38];

async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new ShrinkError("That file couldn't be opened as a picture. Try a JPG, PNG or WebP photo.");
  }
}

function encode(canvas: HTMLCanvasElement, type: ImageType, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

export async function shrinkImage(file: File): Promise<{ blob: Blob; type: ImageType; width: number; height: number }> {
  if (!file.type.startsWith("image/")) throw new ShrinkError("Please pick a picture (JPG, PNG or WebP).");
  if (file.size > MAX_SOURCE_BYTES) throw new ShrinkError("That photo is huge. Please pick one under 25 MB.");

  const bitmap = await decode(file);
  try {
    let type: ImageType = "image/webp";
    let side = Math.min(MAX_IMAGE_SIDE, Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");

    for (let round = 0; round < 8 && side >= 120; round++) {
      const scale = side / Math.max(bitmap.width, bitmap.height);
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new ShrinkError("Your browser couldn't resize the picture.");
      // White under any transparency, so JPEG doesn't turn it black.
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);

      for (const quality of QUALITIES) {
        const blob = await encode(canvas, type, quality);
        if (!blob) continue;
        // Browsers that can't write WebP silently hand back a PNG instead.
        if (blob.type !== type) {
          type = "image/jpeg";
          const jpeg = await encode(canvas, type, quality);
          if (jpeg && jpeg.size <= TARGET) return { blob: jpeg, type, width: canvas.width, height: canvas.height };
          continue;
        }
        if (blob.size <= TARGET) return { blob, type, width: canvas.width, height: canvas.height };
      }
      side = Math.round(side * 0.8);
    }
    throw new ShrinkError("We couldn't make that picture small enough. Try a simpler photo.");
  } finally {
    bitmap.close();
  }
}
