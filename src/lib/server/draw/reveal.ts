import "server-only";
import type { SessionUser } from "../auth/sessions";
import { assignmentAad, hintSenderTag, open } from "../crypto";
import { db } from "../db";
import type { EventState } from "../event";
import { assertMember } from "../guards";
import { mentionedUsernames } from "../../mentions";
import { detectiveAwards, type AwardKey, type GuessVote, type PairStats } from "../../reveal-awards";
import { peekEvent } from "./state";

// The Big Reveal. Until an admin moves the event to "revealed" nothing here
// decrypts anything: the waiting room gets the state and the date only. After
// it, every member sees every pairing (the whole chain), plus who wrote each
// hint and the Detective Awards worked out from the Hint Board guesses.

export type RevealPerson = { username: string; displayName: string };

export type RevealedPair = { santa: RevealPerson; child: RevealPerson } & PairStats;

export type RevealAward = { key: AwardKey; winners: RevealPerson[]; count: number };

export type RevealView =
  | { kind: "waiting"; state: EventState; revealAt: Date | null; serverNow: Date; participantCount: number }
  | {
      kind: "revealed";
      /** The caller's own side of the draw; null if they weren't in it. */
      mine: { santa: RevealPerson; child: RevealPerson; hintsForMe: number; suspects: RevealPerson[] } | null;
      /** Each cycle in gift order (A gave to B, B gave to C, …); normally just one. */
      chains: RevealedPair[][];
      awards: RevealAward[];
    };

type Row = { id: string; santa_ct: Buffer; child_ct: Buffer; key_version: number; version: number };

/** Santa id -> Child id for the whole draw. Only ever called once the event is revealed. */
async function decryptDraw(generationId: string): Promise<Map<string, string>> {
  const rows = await db()<Row[]>`
    SELECT id, santa_ct, child_ct, key_version, version FROM assignments WHERE generation_id = ${generationId}`;
  return new Map(
    rows.map((r) => [
      open(r.santa_ct, assignmentAad(r.id, "santa", r.version), r.key_version),
      open(r.child_ct, assignmentAad(r.id, "child", r.version), r.key_version),
    ]),
  );
}

/**
 * Hint id -> author's user id, by matching each hint's sender tag against the
 * tag of each candidate. Only for a revealed event.
 */
async function revealedHintAuthors(generationId: string, candidates: string[]): Promise<Map<string, string>> {
  const byTag = new Map(candidates.map((id) => [hintSenderTag(generationId, id).toString("hex"), id]));
  const hints = await db()<{ id: string; sender_tag: Buffer }[]>`SELECT id, sender_tag FROM hints WHERE generation_id = ${generationId}`;
  const out = new Map<string, string>();
  for (const h of hints) {
    const author = byTag.get(Buffer.from(h.sender_tag).toString("hex"));
    if (author) out.set(h.id, author);
  }
  return out;
}

/** Hint authors for the Hint Board: empty until the Big Reveal. */
export async function hintAuthorsIfRevealed(): Promise<Map<string, string>> {
  const { state, generationId } = await peekEvent();
  if (state !== "revealed" || !generationId) return new Map();
  const everyone = await db()<{ id: string }[]>`SELECT id FROM users`;
  return revealedHintAuthors(generationId, everyone.map((u) => u.id));
}

export async function getReveal(user: SessionUser): Promise<RevealView> {
  assertMember(user);
  const { state, generationId } = await peekEvent();
  if (state !== "revealed" || !generationId) {
    const [row] = await db()<{ reveal_at: Date | null; server_now: Date; participant_count: number }[]>`
      SELECT s.reveal_at, now() AS server_now,
             coalesce(g.participant_count, (SELECT count(*)::int FROM users WHERE status = 'active')) AS participant_count
      FROM event_settings s LEFT JOIN generations g ON g.status = 'active'`;
    return { kind: "waiting", state, revealAt: row.reveal_at, serverNow: row.server_now, participantCount: row.participant_count };
  }

  const childOf = await decryptDraw(generationId);
  const ids = [...childOf.keys()];
  const users = await db()<{ id: string; username: string; display_name: string }[]>`
    SELECT id, username, display_name FROM users WHERE id = ANY(${ids}::uuid[])`;
  const person = new Map(users.map((u) => [u.id, { username: u.username, displayName: u.display_name }]));
  const byUsername = new Map(users.map((u) => [u.username, { username: u.username, displayName: u.display_name }]));
  const who = (id: string): RevealPerson => person.get(id) ?? { username: "", displayName: "Someone who left" };

  const [authors, hints, guesses] = await Promise.all([
    revealedHintAuthors(generationId, ids),
    db()<{ id: string; recipient: string }[]>`
      SELECT h.id, u.username AS recipient FROM hints h JOIN users u ON u.id = h.recipient_id
      WHERE h.generation_id = ${generationId} AND h.hidden_at IS NULL`,
    db()<{ guesser: string; recipient: string; body: string }[]>`
      SELECT g.username AS guesser, r.username AS recipient, c.body
      FROM hint_comments c JOIN hints h ON h.id = c.hint_id
        JOIN users g ON g.id = c.author_id JOIN users r ON r.id = h.recipient_id
      WHERE h.generation_id = ${generationId} AND h.hidden_at IS NULL AND c.hidden_at IS NULL AND c.is_guess
      ORDER BY c.created_at, c.id`,
  ]);

  const santaOf = new Map([...childOf].map(([santa, child]) => [who(child).username, who(santa).username]));
  const votes: GuessVote[] = guesses.flatMap((g) =>
    mentionedUsernames(g.body, (u) => byUsername.has(u)).map((suspect) => ({ guesser: g.guesser, recipient: g.recipient, suspect })),
  );
  const { pairs, awards } = detectiveAwards({
    santaOf,
    hints: hints.map((h) => ({ recipient: h.recipient, author: authors.has(h.id) ? who(authors.get(h.id)!).username : null })),
    votes,
  });

  // Walk each cycle, starting from the alphabetically first person, so everyone sees the same story.
  const chains: RevealedPair[][] = [];
  const done = new Set<string>();
  const order = [...ids].sort((a, b) => who(a).displayName.localeCompare(who(b).displayName));
  for (const start of order) {
    if (done.has(start)) continue;
    const chain: RevealedPair[] = [];
    for (let santa = start; !done.has(santa); santa = childOf.get(santa)!) {
      done.add(santa);
      const child = childOf.get(santa)!;
      chain.push({ santa: who(santa), child: who(child), ...(pairs.get(who(child).username) ?? { hints: 0, right: 0, wrong: 0 }) });
      if (!childOf.has(child)) break;
    }
    chains.push(chain);
  }

  const myChild = childOf.get(user.id);
  const mySanta = ids.find((id) => childOf.get(id) === user.id);
  const mySuspects = [...new Set(votes.filter((v) => v.guesser === user.username && v.recipient === user.username && v.suspect !== user.username).map((v) => v.suspect))];

  return {
    kind: "revealed",
    mine:
      myChild && mySanta
        ? {
            santa: who(mySanta),
            child: who(myChild),
            hintsForMe: pairs.get(user.username)?.hints ?? 0,
            suspects: mySuspects.flatMap((u) => byUsername.get(u) ?? []),
          }
        : null,
    chains,
    awards: awards.map((a) => ({ ...a, winners: a.winners.flatMap((u) => byUsername.get(u) ?? []) })),
  };
}

/** A fingerprint for the waiting room's poller: it refreshes once the state changes. */
export async function revealToken(user: SessionUser): Promise<string> {
  assertMember(user);
  return (await peekEvent()).state;
}
