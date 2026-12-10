import { describe, expect, it } from "vitest";
import { mentionAtCaret, mentionedUsernames, splitMentions } from "@/lib/mentions";

const known = new Set(["sai", "alan", "rahul.k", "priya_s"]);
const isKnown = (u: string) => known.has(u);

describe("splitMentions", () => {
  it("turns known @usernames into mentions and leaves the rest as text", () => {
    expect(splitMentions("I sit next to @alan and @bob", isKnown)).toEqual([
      { text: "I sit next to " },
      { username: "alan" },
      { text: " and @bob" },
    ]);
  });

  it("matches without case, and trailing punctuation falls back to text", () => {
    expect(splitMentions("Is it @SAI.", isKnown)).toEqual([{ text: "Is it " }, { username: "sai" }, { text: "." }]);
    expect(splitMentions("@rahul.k, @priya_s_", isKnown)).toEqual([{ username: "rahul.k" }, { text: ", " }, { username: "priya_s" }, { text: "_" }]);
  });

  it("ignores email addresses and plain text", () => {
    expect(splitMentions("mail me at x@sai.com", isKnown)).toEqual([{ text: "mail me at x@sai.com" }]);
    expect(splitMentions("no mentions", isKnown)).toEqual([{ text: "no mentions" }]);
    expect(splitMentions("", isKnown)).toEqual([]);
  });

  it("never produces markup: the text comes back exactly, piece by piece", () => {
    const text = '<img src=x onerror="alert(1)"> @alan <b>hi</b>';
    const parts = splitMentions(text, isKnown);
    expect(parts.map((p) => ("text" in p ? p.text : `@${p.username}`)).join("")).toBe(text);
  });
});

describe("mentionedUsernames", () => {
  it("lists distinct known mentions in order", () => {
    expect(mentionedUsernames("@alan or @sai or @alan or @ghost", isKnown)).toEqual(["alan", "sai"]);
  });
});

describe("mentionAtCaret", () => {
  it("finds the mention being typed", () => {
    expect(mentionAtCaret("Hi @ra", 6)).toEqual({ start: 3, query: "ra" });
    expect(mentionAtCaret("@", 1)).toEqual({ start: 0, query: "" });
    expect(mentionAtCaret("(@Al", 4)).toEqual({ start: 1, query: "al" });
  });

  it("ignores emails, finished mentions and text after the caret", () => {
    expect(mentionAtCaret("x@sai", 5)).toBeNull();
    expect(mentionAtCaret("@sai is", 7)).toBeNull();
    expect(mentionAtCaret("Hi @ra", 2)).toBeNull();
  });
});
