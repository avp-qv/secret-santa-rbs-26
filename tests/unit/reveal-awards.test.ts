import { describe, expect, it } from "vitest";
import { detectiveAwards, type GuessVote } from "@/lib/reveal-awards";

// Child -> Santa: bo's Santa is al, cy's is bo, al's is cy.
const santaOf = new Map([
  ["bo", "al"],
  ["cy", "bo"],
  ["al", "cy"],
]);
const vote = (guesser: string, recipient: string, suspect: string): GuessVote => ({ guesser, recipient, suspect });
const awardOf = (r: ReturnType<typeof detectiveAwards>, key: string) => r.awards.find((a) => a.key === key);

describe("detectiveAwards", () => {
  it("counts a correct guess once, however often it is repeated", () => {
    const r = detectiveAwards({ santaOf, hints: [], votes: [vote("cy", "bo", "al"), vote("cy", "bo", "al")] });
    expect(r.pairs.get("bo")).toEqual({ hints: 0, right: 1, wrong: 0 });
    expect(awardOf(r, "sherlock")).toEqual({ key: "sherlock", winners: ["cy"], count: 1 });
  });

  it("counts wrong guesses, and frames the wrongly accused", () => {
    const r = detectiveAwards({ santaOf, hints: [], votes: [vote("bo", "al", "bo"), vote("cy", "bo", "cy")] });
    expect(r.pairs.get("al")?.wrong).toBe(1);
    expect(r.pairs.get("bo")?.wrong).toBe(1);
    expect(awardOf(r, "wrong")?.winners).toEqual(["bo", "cy"]);
    expect(awardOf(r, "framed")?.winners).toEqual(["bo", "cy"]);
  });

  it("gives Solved My Own Case when a Child names their own Santa", () => {
    const r = detectiveAwards({ santaOf, hints: [], votes: [vote("bo", "bo", "al")] });
    expect(awardOf(r, "own_case")?.winners).toEqual(["bo"]);
  });

  it("treats a Santa's guesses about their own Child as bluffs, not right or wrong", () => {
    const r = detectiveAwards({ santaOf, hints: [], votes: [vote("al", "bo", "cy")] });
    expect(r.pairs.get("bo")).toEqual({ hints: 0, right: 0, wrong: 0 });
    expect(awardOf(r, "bluff")?.winners).toEqual(["al"]);
    expect(awardOf(r, "wrong")).toBeUndefined();
  });

  it("ignores guesses naming the Child themselves", () => {
    const r = detectiveAwards({ santaOf, hints: [], votes: [vote("cy", "bo", "bo")] });
    expect(r.awards).toEqual([]);
  });

  it("gives Master of Disguise to a Santa who was only ever guessed wrong", () => {
    const r = detectiveAwards({ santaOf, hints: [], votes: [vote("cy", "bo", "cy")] });
    expect(awardOf(r, "disguise")?.winners).toEqual(["al"]);
    const caught = detectiveAwards({ santaOf, hints: [], votes: [vote("cy", "bo", "cy"), vote("cy", "bo", "al")] });
    expect(awardOf(caught, "disguise")).toBeUndefined();
  });

  it("counts only a Santa's own hints for their own Child toward Chatterbox", () => {
    const r = detectiveAwards({
      santaOf,
      hints: [
        { recipient: "bo", author: "al" },
        { recipient: "bo", author: "al" },
        { recipient: "bo", author: "cy" },
        { recipient: "cy", author: null },
      ],
      votes: [],
    });
    expect(r.pairs.get("bo")?.hints).toBe(2);
    expect(awardOf(r, "chatty")).toEqual({ key: "chatty", winners: ["al"], count: 2 });
  });

  it("lists everyone tied for an award, sorted, and gives none for no activity", () => {
    expect(detectiveAwards({ santaOf, hints: [], votes: [] }).awards).toEqual([]);
    const r = detectiveAwards({ santaOf, hints: [], votes: [vote("cy", "bo", "al"), vote("al", "cy", "bo")] });
    expect(awardOf(r, "sherlock")?.winners).toEqual(["al", "cy"]);
  });
});
