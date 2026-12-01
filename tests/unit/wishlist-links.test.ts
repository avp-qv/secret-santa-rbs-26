import { describe, expect, it } from "vitest";
import { linkLabel, normaliseLink, splitLinks } from "@/lib/wishlist-links";

describe("normaliseLink", () => {
  it("keeps http(s) links and adds https when the scheme is missing", () => {
    expect(normaliseLink(" https://www.nike.com/in/t/shoe?x=1 ")).toBe("https://www.nike.com/in/t/shoe?x=1");
    expect(normaliseLink("http://puma.com")).toBe("http://puma.com/");
    expect(normaliseLink("www.amazon.in/dp/B0FQSK2SLK")).toBe("https://www.amazon.in/dp/B0FQSK2SLK");
  });
  it("refuses anything that isn't a plain web link", () => {
    for (const bad of [
      "",
      "javascript:alert(1)",
      "data:text/html,hi",
      "ftp://files.example.com/a",
      "https://amazon.in@evil.example/",
      "localhost:3100",
      "not a link",
      "nike",
      `https://example.com/${"a".repeat(2000)}`,
    ]) {
      expect(normaliseLink(bad), bad).toBeNull();
    }
  });
});

describe("linkLabel", () => {
  it("shows just the site name", () => {
    expect(linkLabel("https://www.amazon.in/dp/B0G1Z4RYT2?lv=shuf&ref_=cm")).toBe("amazon.in");
    expect(linkLabel("https://in.puma.com/in/en/pd/x")).toBe("in.puma.com");
  });
});

describe("splitLinks", () => {
  it("pulls URLs out of free text, leaving trailing punctuation as text", () => {
    expect(splitLinks("A gym kit. Link :- https://www.amazon.in/Nivia/dp/B0FQSK2SLK/ref=sr_1_9?crid=2JW1. Thanks!")).toEqual([
      { text: "A gym kit. Link :- " },
      { href: "https://www.amazon.in/Nivia/dp/B0FQSK2SLK/ref=sr_1_9?crid=2JW1" },
      { text: ". Thanks!" },
    ]);
  });
  it("leaves text without links alone", () => {
    expect(splitLinks("Black plain cap")).toEqual([{ text: "Black plain cap" }]);
  });
});
