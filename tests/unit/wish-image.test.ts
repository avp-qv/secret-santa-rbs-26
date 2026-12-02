import { describe, expect, it } from "vitest";
import { sniffImageType } from "@/lib/wish-image";

const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

describe("sniffImageType", () => {
  it("knows WebP and JPEG by their bytes", () => {
    expect(sniffImageType(new Uint8Array([...ascii("RIFF"), 1, 2, 3, 4, ...ascii("WEBP")]))).toBe("image/webp");
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
  });

  it("refuses everything else, whatever the file claims to be", () => {
    for (const bytes of [
      [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], // PNG
      ascii("GIF89a"),
      ascii("<svg xmlns='http://www.w3.org/2000/svg'>"),
      ascii("RIFF\0\0\0\0WAVE"),
      [0xff, 0xd8],
      [],
    ]) {
      expect(sniffImageType(new Uint8Array(bytes))).toBeNull();
    }
  });
});
