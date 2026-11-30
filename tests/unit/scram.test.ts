import { describe, expect, it } from "vitest";
import { scramVerifier } from "../../scripts/lib/migrator";

describe("scramVerifier", () => {
  it("matches the format Postgres stores and never contains the password", () => {
    const password = "correct-horse-battery-staple";
    const v = scramVerifier(password);
    expect(v).toMatch(/^SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);
    expect(v).not.toContain(password);
    expect(v).not.toContain("'");
  });

  it("uses a fresh salt each time", () => {
    expect(scramVerifier("same")).not.toBe(scramVerifier("same"));
  });
});
