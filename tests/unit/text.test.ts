import { describe, expect, it } from "vitest";
import { multiLine, singleLine } from "@/lib/server/text";

// Invisible characters are written as \u escapes so the test stays readable:
// U+200B zero-width space, U+202E right-to-left override, U+0007 bell.

describe("singleLine", () => {
  it("collapses whitespace, drops invisible characters and turns control characters into spaces", () => {
    expect(singleLine("  a\n\tb\u200B\u202Ec\u0007d ")).toBe("a bc d");
  });
});

describe("multiLine", () => {
  it("keeps line breaks, at most one blank line in a row", () => {
    expect(multiLine("Hi\r\n\r\n\r\n\r\nthere\rfriend")).toBe("Hi\n\nthere\nfriend");
  });
  it("turns tabs and control characters into single spaces and trims each line", () => {
    expect(multiLine("  a\t\tb\u0007c  \n   d   ")).toBe("a b c\nd");
  });
  it("removes invisible format characters such as bidi overrides", () => {
    expect(multiLine("abc\u202Edef\u200B")).toBe("abcdef");
  });
});
