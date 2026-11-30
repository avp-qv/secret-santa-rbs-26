import { describe, expect, it } from "vitest";
import {
  assignmentAad,
  assignmentTag,
  currentKeyVersion,
  messageAad,
  open,
  seal,
} from "@/lib/server/crypto";

const GEN = "6f1b6a3e-0000-4000-8000-000000000001";
const OTHER_GEN = "6f1b6a3e-0000-4000-8000-000000000002";
const USER = "0b8e7c52-0000-4000-8000-0000000000aa";
const ROW = "a1a1a1a1-0000-4000-8000-000000000003";

describe("seal/open", () => {
  it("round-trips text, including non-ASCII", () => {
    const aad = assignmentAad(ROW, "child", 1);
    const text = "Rahul ₹ 🎁 नमस्ते";
    expect(open(seal(text, aad), aad, currentKeyVersion())).toBe(text);
  });

  it("produces a different ciphertext every time (random IV)", () => {
    const aad = messageAad(ROW);
    expect(seal(USER, aad).equals(seal(USER, aad))).toBe(false);
  });

  it("never contains the plaintext", () => {
    const sealed = seal(USER, messageAad(ROW));
    expect(sealed.includes(Buffer.from(USER))).toBe(false);
  });

  it("rejects a ciphertext moved to another row, field or version", () => {
    const sealed = seal(USER, assignmentAad(ROW, "child", 1));
    const v = currentKeyVersion();
    expect(() => open(sealed, assignmentAad(ROW, "santa", 1), v)).toThrow("Unable to decrypt record");
    expect(() => open(sealed, assignmentAad(ROW, "child", 2), v)).toThrow("Unable to decrypt record");
    expect(() => open(sealed, assignmentAad(GEN, "child", 1), v)).toThrow("Unable to decrypt record");
  });

  it("rejects tampering and unknown key versions", () => {
    const aad = messageAad(ROW);
    const sealed = seal("hello", aad);
    const tampered = Buffer.from(sealed);
    tampered[tampered.length - 1] ^= 0x01;
    expect(() => open(tampered, aad, currentKeyVersion())).toThrow("Unable to decrypt record");
    expect(() => open(sealed.subarray(0, 10), aad, currentKeyVersion())).toThrow("Unable to decrypt record");
    expect(() => open(sealed, aad, currentKeyVersion() + 1)).toThrow("Unable to decrypt record");
  });

  it("does not leak the AAD or input in error messages", () => {
    const secretAad = assignmentAad(USER, "child", 1);
    try {
      open(Buffer.alloc(64), secretAad, currentKeyVersion());
      expect.unreachable();
    } catch (err) {
      expect(String((err as Error).message)).not.toContain(USER);
    }
  });
});

describe("assignmentTag", () => {
  it("is a deterministic 32-byte value", () => {
    const a = assignmentTag("santa", GEN, USER);
    expect(a).toHaveLength(32);
    expect(a.equals(assignmentTag("santa", GEN, USER))).toBe(true);
  });

  it("differs between santa and child for the same person (cycle cannot be chained)", () => {
    expect(assignmentTag("santa", GEN, USER).equals(assignmentTag("child", GEN, USER))).toBe(false);
  });

  it("differs between generations", () => {
    expect(assignmentTag("santa", GEN, USER).equals(assignmentTag("santa", OTHER_GEN, USER))).toBe(false);
  });
});
