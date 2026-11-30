import { afterEach, describe, expect, it, vi } from "vitest";
import { drawCycle, randomCycle, validateCycle, type Pair } from "@/lib/server/draw/cycle";

const people = (n: number) => Array.from({ length: n }, (_, i) => `p${i}`);

/** Independent re-check of every property the brief asks for. */
function assertValidDraw(ids: string[], pairs: Pair[]) {
  const n = ids.length;
  expect(pairs).toHaveLength(n);
  const santas = pairs.map((p) => p.santa).sort();
  const children = pairs.map((p) => p.child).sort();
  expect(santas).toEqual([...ids].sort()); // everyone is a Santa exactly once
  expect(children).toEqual([...ids].sort()); // everyone is a Child exactly once
  for (const p of pairs) expect(p.santa).not.toBe(p.child); // nobody draws themselves

  const childOf = new Map(pairs.map((p) => [p.santa, p.child]));
  const seen = new Set<string>();
  let cur = ids[0];
  do {
    seen.add(cur);
    cur = childOf.get(cur)!;
  } while (cur !== ids[0]);
  expect(seen.size).toBe(n); // one single cycle through everyone

  if (n > 2) for (const p of pairs) expect(childOf.get(p.child)).not.toBe(p.santa); // no A↔B
}

afterEach(() => vi.restoreAllMocks());

describe("randomCycle", () => {
  for (let n = 2; n <= 50; n++) {
    it(`produces a valid draw for n = ${n}`, () => {
      const ids = people(n);
      for (let round = 0; round < 20; round++) {
        const pairs = randomCycle(ids);
        assertValidDraw(ids, pairs);
        expect(validateCycle(ids, pairs)).toBeNull();
      }
    });
  }

  it("never uses Math.random", () => {
    const spy = vi.spyOn(Math, "random");
    randomCycle(people(30));
    drawCycle(people(10), [["p0", "p1"]]);
    expect(spy).not.toHaveBeenCalled();
  });

  it("is uniform over all (n-1)! cycles (n = 4, so 6 cycles)", () => {
    const ids = people(4);
    const counts = new Map<string, number>();
    const draws = 12_000;
    for (let i = 0; i < draws; i++) {
      const childOf = new Map(randomCycle(ids).map((p) => [p.santa, p.child]));
      const key = ids.map((id) => childOf.get(id)).join(",");
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    expect(counts.size).toBe(6);
    // Expected 2000 each, standard deviation ≈ 41; allow a very wide ±400.
    for (const c of counts.values()) expect(Math.abs(c - draws / 6)).toBeLessThan(400);
  });
});

describe("validateCycle", () => {
  const ids = people(4);
  const pair = (santa: string, child: string) => ({ santa, child });

  it("accepts a valid cycle", () => {
    expect(validateCycle(ids, [pair("p0", "p1"), pair("p1", "p2"), pair("p2", "p3"), pair("p3", "p0")])).toBeNull();
  });

  it("allows the unavoidable mutual pair when n = 2", () => {
    expect(validateCycle(["a", "b"], [pair("a", "b"), pair("b", "a")])).toBeNull();
  });

  it.each([
    ["self-assignment", [pair("p0", "p0"), pair("p1", "p2"), pair("p2", "p3"), pair("p3", "p1")]],
    ["more than one cycle", [pair("p0", "p1"), pair("p1", "p0"), pair("p2", "p3"), pair("p3", "p2")]],
    ["someone has two Santas", [pair("p0", "p1"), pair("p1", "p2"), pair("p2", "p1"), pair("p3", "p0")]],
    ["someone has two Children", [pair("p0", "p1"), pair("p0", "p2"), pair("p2", "p3"), pair("p3", "p0")]],
    ["wrong number of assignments", [pair("p0", "p1"), pair("p1", "p2"), pair("p2", "p0")]],
    ["unknown participant", [pair("p0", "p1"), pair("p1", "p2"), pair("p2", "x9"), pair("x9", "p0")]],
  ])("rejects %s", (problem, pairs) => {
    expect(validateCycle(ids, pairs)).toBe(problem);
  });

  it("rejects excluded pairs in either direction", () => {
    const cycle = [pair("p0", "p1"), pair("p1", "p2"), pair("p2", "p3"), pair("p3", "p0")];
    expect(validateCycle(ids, cycle, [["p1", "p0"]])).toBe("excluded pair");
    expect(validateCycle(ids, cycle, [["p0", "p2"]])).toBeNull();
  });
});

describe("drawCycle with exclusions", () => {
  it("respects exclusions", () => {
    const ids = people(8);
    const exclusions = [["p0", "p1"], ["p2", "p3"], ["p4", "p5"]] as const;
    for (let i = 0; i < 200; i++) {
      const pairs = drawCycle(ids, exclusions);
      assertValidDraw(ids, pairs);
      for (const { santa, child } of pairs) {
        for (const [a, b] of exclusions) expect([santa, child].sort()).not.toEqual([a, b].sort());
      }
    }
  });

  it("gives up clearly when exclusions make a draw impossible", () => {
    // With 3 people every cycle pairs everyone with everyone, so any exclusion is impossible.
    expect(() => drawCycle(people(3), [["p0", "p1"]], 500)).toThrow("no valid draw");
  });
});
