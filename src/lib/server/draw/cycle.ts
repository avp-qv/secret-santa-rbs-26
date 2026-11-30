import "server-only";
import { randomInt } from "node:crypto";

// Pure assignment-cycle logic. No database, no logging: the plaintext pairing
// only ever exists in the memory of the request that generates it.

export type Pair = { santa: string; child: string };
export type Exclusion = readonly [string, string];

/** Cryptographically secure Fisher–Yates shuffle (never Math.random). */
export function secureShuffle<T>(items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * One random Hamiltonian cycle: shuffle, then each person gives to the next.
 * Every one of the (n-1)! possible cycles is equally likely. A single cycle
 * means nobody draws themselves, everyone has exactly one Santa and one Child,
 * and (for n > 2) nobody is paired both ways.
 */
export function randomCycle(ids: readonly string[]): Pair[] {
  const order = secureShuffle(ids);
  return order.map((santa, i) => ({ santa, child: order[(i + 1) % order.length] }));
}

const pairKey = (a: string, b: string) => (a < b ? `${a}\x1f${b}` : `${b}\x1f${a}`);

/** Returns the first rule the pairs break, or null if they form a valid draw. */
export function validateCycle(ids: readonly string[], pairs: readonly Pair[], exclusions: readonly Exclusion[] = []): string | null {
  const n = ids.length;
  if (n < 2) return "need at least 2 participants";
  if (new Set(ids).size !== n) return "duplicate participant";
  if (pairs.length !== n) return "wrong number of assignments";

  const everyone = new Set(ids);
  const childOf = new Map<string, string>();
  const children = new Set<string>();
  for (const { santa, child } of pairs) {
    if (!everyone.has(santa) || !everyone.has(child)) return "unknown participant";
    if (santa === child) return "self-assignment";
    if (childOf.has(santa)) return "someone has two Children";
    if (children.has(child)) return "someone has two Santas";
    childOf.set(santa, child);
    children.add(child);
  }

  // Follow the chain from one person: it must visit everyone before returning.
  let current = ids[0];
  for (let steps = 1; steps <= n; steps++) {
    current = childOf.get(current)!;
    if (current === ids[0] && steps < n) return "more than one cycle";
  }
  if (current !== ids[0]) return "not a cycle";

  // Implied by a single cycle when n > 2; kept as an explicit safeguard.
  if (n > 2) {
    for (const { santa, child } of pairs) {
      if (childOf.get(child) === santa) return "mutual pair";
    }
  }

  const excluded = new Set(exclusions.map(([a, b]) => pairKey(a, b)));
  for (const { santa, child } of pairs) {
    if (excluded.has(pairKey(santa, child))) return "excluded pair";
  }
  return null;
}

/**
 * Draws a valid cycle. With exclusions, uses rejection sampling, which keeps
 * the result uniform over all cycles that respect the exclusions.
 */
export function drawCycle(ids: readonly string[], exclusions: readonly Exclusion[] = [], maxAttempts = 20_000): Pair[] {
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const pairs = randomCycle(ids);
    const problem = validateCycle(ids, pairs, exclusions);
    if (problem === null) return pairs;
    if (problem !== "excluded pair") throw new Error(`invalid draw: ${problem}`);
  }
  throw new Error("no valid draw found with these exclusions");
}
