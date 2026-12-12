// The Detective Awards at the Big Reveal: who read the Hint Board right, who
// got fooled, and which Santa fooled them. Pure, so it can be unit tested.

/** One @mention in a guess: `guesser` thinks `suspect` is the Santa of `recipient`. */
export type GuessVote = { guesser: string; recipient: string; suspect: string };

export type AwardKey = "sherlock" | "own_case" | "disguise" | "bluff" | "framed" | "chatty" | "wrong";

export type Award = { key: AwardKey; winners: string[]; count: number };

export type PairStats = { hints: number; right: number; wrong: number };

export type AwardInput = {
  /** Child username -> Santa username, for everyone in the draw. */
  santaOf: Map<string, string>;
  /** The author of each hint (null when unknown), with its recipient. */
  hints: { recipient: string; author: string | null }[];
  votes: GuessVote[];
};

/** Everyone tied for the top score, if the top score is at least 1. */
function top(scores: Map<string, number>): { winners: string[]; count: number } | null {
  const best = Math.max(0, ...scores.values());
  if (best < 1) return null;
  return { winners: [...scores].filter(([, n]) => n === best).map(([u]) => u).sort(), count: best };
}

const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

/**
 * Per-Child stats (keyed by the Child's username) and the awards. One vote per
 * guesser, recipient and suspect, however many times it was repeated. A
 * Santa's "guesses" about their own Child are bluffs: they don't count as right
 * or wrong, they earn the Bluff Master award instead.
 */
export function detectiveAwards({ santaOf, hints, votes }: AwardInput): { pairs: Map<string, PairStats>; awards: Award[] } {
  const pairs = new Map<string, PairStats>([...santaOf.keys()].map((c) => [c, { hints: 0, right: 0, wrong: 0 }]));
  const right = new Map<string, number>();
  const wrong = new Map<string, number>();
  const ownCase = new Map<string, number>();
  const fooled = new Map<string, number>();
  const caught = new Set<string>();
  const bluffs = new Map<string, number>();
  const framed = new Map<string, number>();
  const chatty = new Map<string, number>();

  for (const h of hints) {
    if (!h.author || santaOf.get(h.recipient) !== h.author) continue;
    bump(chatty, h.author);
    pairs.get(h.recipient)!.hints += 1;
  }

  const seen = new Set<string>();
  for (const v of votes) {
    const santa = santaOf.get(v.recipient);
    const key = `${v.guesser}\u0000${v.recipient}\u0000${v.suspect}`;
    if (!santa || v.suspect === v.recipient || seen.has(key)) continue;
    seen.add(key);
    if (v.guesser === santa) {
      if (v.suspect !== santa) bump(bluffs, santa);
      continue;
    }
    const stats = pairs.get(v.recipient)!;
    if (v.suspect === santa) {
      stats.right += 1;
      bump(right, v.guesser);
      caught.add(santa);
      if (v.guesser === v.recipient) bump(ownCase, v.guesser);
    } else {
      stats.wrong += 1;
      bump(wrong, v.guesser);
      bump(fooled, santa);
      bump(framed, v.suspect);
    }
  }
  for (const s of caught) fooled.delete(s);

  const awards: Award[] = [];
  const add = (key: AwardKey, scores: Map<string, number>) => {
    const t = top(scores);
    if (t) awards.push({ key, ...t });
  };
  add("sherlock", right);
  add("own_case", new Map([...ownCase].map(([u]) => [u, 1])));
  add("disguise", fooled);
  add("bluff", bluffs);
  add("framed", framed);
  add("chatty", chatty);
  add("wrong", wrong);
  return { pairs, awards };
}
