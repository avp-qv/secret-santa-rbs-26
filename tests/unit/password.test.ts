import { describe, expect, it } from "vitest";
import { checkNewPassword, generateTempPassword, hashPassword, verifyPassword } from "@/lib/server/password";

describe("password hashing", () => {
  it("hashes with argon2id in PHC format and verifies", async () => {
    const hash = await hashPassword("tinsel-and-tea");
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$[A-Za-z0-9+/]+\$[A-Za-z0-9+/]+$/);
    expect(hash).not.toContain("tinsel");
    expect(await verifyPassword("tinsel-and-tea", hash)).toBe(true);
    expect(await verifyPassword("tinsel-and-te", hash)).toBe(false);
  });

  it("salts every hash", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  it("treats Unicode-equivalent passwords the same (NFKC)", async () => {
    const hash = await hashPassword("ﬁre"); // U+FB01 ligature
    expect(await verifyPassword("fire", hash)).toBe(true);
  });

  it("rejects malformed stored hashes instead of throwing", async () => {
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "$2b$10$notargon")).toBe(false);
  });
});

describe("checkNewPassword", () => {
  it("enforces length and not containing the username", () => {
    expect(checkNewPassword("short", "sai")).toMatch(/at least 8/);
    expect(checkNewPassword("x".repeat(129), "sai")).toMatch(/at most 128/);
    expect(checkNewPassword("hello-SAI-123", "sai")).toMatch(/username/);
    expect(checkNewPassword("snowy-evening", "sai")).toBeNull();
  });

  it("rejects common and repeated passwords but allows unrelated words", () => {
    for (const bad of ["password", "Password123", "qwerty12", "11111111", "12345678", "Santa@2026", "Welcome#1"]) {
      expect(checkNewPassword(bad, "sai")).toMatch(/easy to guess/);
    }
    expect(checkNewPassword("correct-horse-battery", "sai")).toBeNull();
    expect(checkNewPassword("north-pole-2026", "sai")).toBeNull();
  });
});

describe("generateTempPassword", () => {
  it("is four groups of unambiguous characters, different each time", () => {
    const a = generateTempPassword();
    expect(a).toMatch(/^[a-hj-km-np-z2-9]{4}(-[a-hj-km-np-z2-9]{4}){3}$/);
    expect(a).not.toBe(generateTempPassword());
  });
});
