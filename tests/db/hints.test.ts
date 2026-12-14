import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type postgres from "postgres";
import type { SessionUser } from "@/lib/server/auth/sessions";
import { assignmentTag } from "@/lib/server/crypto";
import { generateAssignments, resetAssignments } from "@/lib/server/draw/admin";
import { spin } from "@/lib/server/draw/mission";
import {
  addHintComment,
  adminDeleteHint,
  adminDeleteHintComment,
  deleteMyHint,
  deleteMyHintComment,
  getHintBoard,
  HINT_MAX,
  HINTS_PER_SANTA,
  hintBoardToken,
  postHint,
  setHintCommentHidden,
  setHintHidden,
} from "@/lib/server/hints";
import { closeAppDb, ownerSql } from "../helpers/db";
import { activeGenerationId, freshEvent, resetEvent, storedPairs } from "../helpers/draw";

let owner: postgres.Sql;
let admin: SessionUser;
let players: SessionUser[];
/** santa id -> child id, from the decrypted draw. */
let childOf: Map<string, string>;

const byId = (id: string) => players.find((p) => p.id === id)!;
const childFor = (santa: SessionUser) => byId(childOf.get(santa.id)!);
/** A non-admin Santa whose Child is also not the admin. */
const plainSanta = () => players.find((p) => p.role !== "admin" && childFor(p).role !== "admin")!;

beforeAll(() => {
  owner = ownerSql();
});

afterAll(async () => {
  await resetEvent(owner);
  await owner.end();
  await closeAppDb();
});

async function drawn(n = 5) {
  ({ admin, players } = await freshEvent(owner, n));
  await generateAssignments(admin);
  childOf = new Map((await storedPairs(owner)).map((p) => [p.santa, p.child]));
}

const clearLimits = () => owner`DELETE FROM santa.rate_limits`;

describe("posting", () => {
  it("is closed before names are drawn, and the board is empty", async () => {
    ({ admin, players } = await freshEvent(owner, 4));
    await expect(postHint(players[1], players[2].username, "I like tea")).rejects.toThrow("once names are drawn");
    const board = await getHintBoard(players[1]);
    expect(board.hints).toEqual([]);
    expect(board.posting).toEqual({ open: false, reason: "not_drawn" });
  });

  it("needs the spin first, with the same answer for every name (no way to fish for your Child)", async () => {
    await drawn();
    const santa = plainSanta();
    expect((await getHintBoard(santa)).posting).toEqual({ open: false, reason: "spin_first" });
    const others = players.filter((p) => p.id !== santa.id);
    const errors = await Promise.all(others.map((p) => postHint(santa, p.username, "A clue").catch((e: Error) => e.message)));
    expect(new Set(errors)).toEqual(new Set(["Spin the wheel on My Mission first, then you can drop hints for your Child."]));
    const [{ n }] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM santa.hints`;
    expect(n).toBe(0);
  });

  it("after the spin, accepts hints only for the sender's own Child", async () => {
    await drawn();
    const santa = plainSanta();
    await spin(santa);
    expect((await getHintBoard(santa)).posting).toEqual({ open: true });
    const child = childFor(santa);
    const notChild = players.find((p) => p.id !== santa.id && p.id !== child.id)!;

    await expect(postHint(santa, notChild.username, "Pretending")).rejects.toThrow("only drop hints for your own Child");
    await expect(postHint(santa, santa.username, "Me!")).rejects.toThrow("for yourself");
    await expect(postHint(santa, "nobody_here", "Who?")).rejects.toThrow("Choose someone from the list");
    await expect(postHint(santa, "", "Who?")).rejects.toThrow("Choose who the hint is for");

    await postHint(santa, child.username, "  My desk is full of\ttiny cars \u200B ");
    const board = await getHintBoard(players[0]);
    expect(board.hints.map((h) => [h.recipient, h.recipientName, h.body])).toEqual([[child.username, child.displayName, "My desk is full of tiny cars"]]);
  });

  it("validates the text", async () => {
    await drawn();
    const santa = plainSanta();
    await spin(santa);
    const child = childFor(santa).username;
    await expect(postHint(santa, child, "   ")).rejects.toThrow("Please write a hint");
    await expect(postHint(santa, child, null)).rejects.toThrow("Please write a hint");
    await expect(postHint(santa, child, "x".repeat(HINT_MAX + 1))).rejects.toThrow(/under 250/);
    await postHint(santa, child, "x".repeat(HINT_MAX));
  });

  it("refuses an exact duplicate and caps how many hints one Santa has", async () => {
    await drawn();
    const santa = plainSanta();
    await spin(santa);
    const child = childFor(santa).username;
    await postHint(santa, child, "Same clue");
    await expect(postHint(santa, child, "Same clue")).rejects.toThrow("already dropped that exact hint");
    for (let i = 1; i < HINTS_PER_SANTA; i++) {
      await clearLimits();
      await postHint(santa, child, `Clue ${i}`);
    }
    await clearLimits();
    await expect(postHint(santa, child, "One too many")).rejects.toThrow(`already dropped ${HINTS_PER_SANTA} hints`);
  });

  it("is rate-limited", async () => {
    await drawn();
    const santa = plainSanta();
    await spin(santa);
    await clearLimits();
    for (let i = 0; i < 5; i++) await postHint(santa, childFor(santa).username, `Hint ${i}`);
    await expect(postHint(santa, childFor(santa).username, "Hint 6")).rejects.toThrow("That's a lot of hints");
  });

  it("closes at the Big Reveal, while the board stays readable", async () => {
    await drawn();
    const santa = plainSanta();
    await spin(santa);
    await postHint(santa, childFor(santa).username, "Before the reveal");
    await owner`UPDATE santa.event_settings SET state = 'revealed'`;
    await expect(postHint(santa, childFor(santa).username, "After")).rejects.toThrow("Big Reveal");
    const board = await getHintBoard(players[0]);
    expect(board.posting).toEqual({ open: false, reason: "closed" });
    expect(board.hints).toHaveLength(1);
    await owner`UPDATE santa.event_settings SET state = 'generated'`;
  });
});

describe("anonymity", () => {
  it("the board says nothing about who wrote a hint, to anyone (admins included)", async () => {
    await drawn(6);
    const santa = plainSanta();
    await spin(santa);
    await postHint(santa, childFor(santa).username, "I always bring cake");

    for (const viewer of players.filter((p) => p.id !== santa.id)) {
      const board = await getHintBoard(viewer);
      expect(Object.keys(board.hints[0]).sort()).toEqual(["author", "body", "comments", "hidden", "id", "postedHour", "recipient", "recipientName"]);
      expect(board.hints[0].author).toBeNull();
      expect(board.revealed).toBe(false);
      const json = JSON.stringify(board.hints);
      for (const leak of [santa.id, santa.username, santa.displayName]) expect(json).not.toContain(leak);
      expect(board.mine).toEqual([]);
    }
    // Only the sender sees it among their own hints.
    expect((await getHintBoard(santa)).mine.map((h) => h.body)).toEqual(["I always bring cake"]);
  });

  it("names the author of every hint once the Big Reveal has happened, and not before", async () => {
    await drawn(6);
    const santa = plainSanta();
    await spin(santa);
    await postHint(santa, childFor(santa).username, "I always bring cake");
    const viewer = players.find((p) => p.id !== santa.id)!;

    await owner`UPDATE santa.event_settings SET state = 'revealed'`;
    const board = await getHintBoard(viewer);
    expect(board.revealed).toBe(true);
    expect(board.hints[0].author).toEqual({ username: santa.username, displayName: santa.displayName });
  });

  it("shows only the hour (in India time), never the exact time", async () => {
    await drawn();
    const santa = plainSanta();
    await spin(santa);
    await postHint(santa, childFor(santa).username, "Tick tock");
    const [hint] = (await getHintBoard(players[0])).hints;
    const ist = new Date(new Date(hint.postedHour).getTime() + 330 * 60_000);
    expect([ist.getUTCMinutes(), ist.getUTCSeconds(), ist.getUTCMilliseconds()]).toEqual([0, 0, 0]);
  });

  it("the stored row has no sender id, and its tag matches no assignment tag", async () => {
    await drawn();
    const santa = plainSanta();
    await spin(santa);
    await postHint(santa, childFor(santa).username, "Stored clue");
    const [row] = await owner<{ sender_tag: Buffer }[]>`SELECT * FROM santa.hints`;
    expect(JSON.stringify(row)).not.toContain(santa.id);
    const gen = await activeGenerationId(owner);
    for (const kind of ["santa", "child"] as const) expect(row.sender_tag.equals(assignmentTag(kind, gen, santa.id))).toBe(false);
    const [{ n }] = await owner<{ n: number }[]>`
      SELECT count(*)::int AS n FROM santa.assignments WHERE santa_tag = ${row.sender_tag} OR child_tag = ${row.sender_tag}`;
    expect(n).toBe(0);
  });

  it("only the sender can delete a hint; anyone else gets the same answer as for a missing one", async () => {
    await drawn();
    const santa = plainSanta();
    await spin(santa);
    await postHint(santa, childFor(santa).username, "Delete me");
    const [hint] = (await getHintBoard(players[0])).hints;
    for (const p of players.filter((p) => p.id !== santa.id)) {
      await expect(deleteMyHint(p, hint.id)).rejects.toThrow("That hint is already gone.");
    }
    await deleteMyHint(santa, hint.id);
    expect((await getHintBoard(players[0])).hints).toEqual([]);
  });
});

describe("moderation and lifecycle", () => {
  it("admins hide a hint: gone for members, flagged for admins and for its sender; audited without details", async () => {
    await drawn();
    const santa = plainSanta();
    await spin(santa);
    await postHint(santa, childFor(santa).username, "Too revealing");
    const [hint] = (await getHintBoard(admin)).hints;
    const member = players.find((p) => p.role !== "admin" && p.id !== santa.id)!;
    await expect(setHintHidden(member, hint.id, true)).rejects.toThrow("Only admins");

    await setHintHidden(admin, hint.id, true);
    expect((await getHintBoard(member)).hints).toEqual([]);
    expect((await getHintBoard(admin)).hints.map((h) => h.hidden)).toEqual([true]);
    expect((await getHintBoard(santa)).mine.map((h) => h.hidden)).toEqual([true]);

    const [entry] = await owner<{ target_user_id: string | null; metadata: object; reason: string | null }[]>`
      SELECT target_user_id, metadata, reason FROM santa.audit_log WHERE action = 'hint.hidden' AND actor_id = ${admin.id}`;
    expect(entry).toEqual({ target_user_id: null, metadata: {}, reason: null });

    await setHintHidden(admin, hint.id, false);
    expect((await getHintBoard(member)).hints).toHaveLength(1);
  });

  it("admins delete hints and comments for good; members can't", async () => {
    await drawn(6);
    const santa = plainSanta();
    await spin(santa);
    await postHint(santa, childFor(santa).username, "It's me, the one with the red bike");
    const [hint] = (await getHintBoard(admin)).hints;
    const [a, b] = players.filter((p) => p.role !== "admin" && p.id !== santa.id);
    await addHintComment(a, hint.id, "Bad words here", false);
    await addHintComment(b, hint.id, "Nice clue", false);
    const [bad, nice] = (await getHintBoard(admin)).hints[0].comments;

    await expect(adminDeleteHintComment(b, bad.id)).rejects.toThrow("Only admins");
    await expect(adminDeleteHint(a, hint.id)).rejects.toThrow("Only admins");

    await adminDeleteHintComment(admin, bad.id);
    expect((await getHintBoard(a)).hints[0].comments.map((c) => c.id)).toEqual([nice.id]);
    const [entry] = await owner<{ target_user_id: string; metadata: object }[]>`
      SELECT target_user_id, metadata FROM santa.audit_log WHERE action = 'hint.comment_deleted' AND actor_id = ${admin.id}`;
    expect(entry).toEqual({ target_user_id: a.id, metadata: {} });

    await adminDeleteHint(admin, hint.id);
    expect((await getHintBoard(admin)).hints).toEqual([]);
    const [{ n }] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM santa.hint_comments`;
    expect(n).toBe(0);
    const [del] = await owner<{ target_user_id: string | null; metadata: object }[]>`
      SELECT target_user_id, metadata FROM santa.audit_log WHERE action = 'hint.deleted' AND actor_id = ${admin.id}`;
    expect(del).toEqual({ target_user_id: null, metadata: {} });
    await expect(adminDeleteHint(admin, hint.id)).rejects.toThrow("already gone");
  });

  it("resetting the draw deletes its hints", async () => {
    await drawn();
    const santa = plainSanta();
    await spin(santa);
    await postHint(santa, childFor(santa).username, "Soon gone");
    await resetAssignments(admin, "RESET");
    const [{ n }] = await owner<{ n: number }[]>`SELECT count(*)::int AS n FROM santa.hints`;
    expect(n).toBe(0);
  });

  it("the poll token changes with new hints and comments", async () => {
    await drawn();
    const santa = plainSanta();
    await spin(santa);
    const t0 = await hintBoardToken(players[0]);
    await postHint(santa, childFor(santa).username, "New!");
    const t1 = await hintBoardToken(players[0]);
    expect(t1).not.toBe(t0);
    const [hint] = (await getHintBoard(players[0])).hints;
    await addHintComment(players[0], hint.id, "Ooh", false);
    expect(await hintBoardToken(players[0])).not.toBe(t1);
  });
});

describe("comments and guesses", () => {
  async function boardWithHint() {
    await drawn(6);
    const santa = plainSanta();
    await spin(santa);
    const child = childFor(santa);
    await postHint(santa, child.username, "Guess me");
    const [hint] = (await getHintBoard(players[0])).hints;
    return { santa, child, hint };
  }

  it("are signed, oldest first, and everyone sees them", async () => {
    const { hint, child } = await boardWithHint();
    const other = players.find((p) => p.id !== child.id)!;
    await addHintComment(child, hint.id, "Hmm, who could it be?", false);
    await addHintComment(other, hint.id, "  Not me!  ", false);

    const seen = (await getHintBoard(child)).hints[0].comments;
    expect(seen.map((c) => [c.authorUsername, c.body, c.mine])).toEqual([
      [child.username, "Hmm, who could it be?", true],
      [other.username, "Not me!", false],
    ]);
  });

  it("a guess must @mention a suspect other than the hint's recipient", async () => {
    const { hint, child } = await boardWithHint();
    const suspect = players.find((p) => p.id !== child.id)!;
    await expect(addHintComment(child, hint.id, "I think it's someone", true)).rejects.toThrow("Mention who you think");
    await expect(addHintComment(child, hint.id, `Is it @${child.username}?`, true)).rejects.toThrow("Mention who you think");
    await expect(addHintComment(child, hint.id, "@not_a_member_x", true)).rejects.toThrow("Mention who you think");
    await addHintComment(child, hint.id, `I bet it's @${suspect.username.toUpperCase()}!`, true);
    expect((await getHintBoard(child)).hints[0].comments.map((c) => c.isGuess)).toEqual([true]);
  });

  it("replies attach to the top-level comment, reject bad parents and go with it when deleted", async () => {
    const { hint } = await boardWithHint();
    const [a, b] = players.filter((p) => p.role !== "admin");
    await addHintComment(a, hint.id, "Top level", false);
    const [top] = (await getHintBoard(a)).hints[0].comments;
    expect(top.parentId).toBeNull();

    await addHintComment(b, hint.id, `@${a.username} agreed`, false, top.id);
    const [, reply] = (await getHintBoard(a)).hints[0].comments;
    expect(reply.parentId).toBe(top.id);
    // A reply to a reply is flattened under the same top-level comment.
    await addHintComment(a, hint.id, "Thanks", false, reply.id);
    expect((await getHintBoard(a)).hints[0].comments.map((c) => c.parentId)).toEqual([null, top.id, top.id]);

    await expect(addHintComment(a, hint.id, "Orphan", false, "not-a-uuid")).rejects.toThrow("already gone");
    await expect(addHintComment(a, hint.id, "Orphan", false, crypto.randomUUID())).rejects.toThrow("already gone");

    await deleteMyHintComment(a, top.id);
    expect((await getHintBoard(a)).hints[0].comments).toEqual([]);
  });

  it("validates, de-duplicates and only lets authors delete their own", async () => {
    const { hint } = await boardWithHint();
    const [a, b] = players.filter((p) => p.role !== "admin");
    await expect(addHintComment(a, hint.id, " ", false)).rejects.toThrow("Please write a comment");
    await expect(addHintComment(a, hint.id, "y".repeat(301), false)).rejects.toThrow(/under 300/);
    await expect(addHintComment(a, "not-a-uuid", "Hi", false)).rejects.toThrow("no longer on the board");
    await addHintComment(a, hint.id, "Hello", false);
    await expect(addHintComment(a, hint.id, "Hello", false)).rejects.toThrow("just posted that");

    const [comment] = (await getHintBoard(a)).hints[0].comments;
    await expect(deleteMyHintComment(b, comment.id)).rejects.toThrow("already gone");
    await deleteMyHintComment(a, comment.id);
    expect((await getHintBoard(a)).hints[0].comments).toEqual([]);
  });

  it("admins hide comments (the author still sees theirs, flagged); hidden hints take no comments", async () => {
    const { hint } = await boardWithHint();
    const [a, b] = players.filter((p) => p.role !== "admin");
    await addHintComment(a, hint.id, "Rude remark", false);
    const [comment] = (await getHintBoard(a)).hints[0].comments;
    await setHintCommentHidden(admin, comment.id, true);
    expect((await getHintBoard(b)).hints[0].comments).toEqual([]);
    expect((await getHintBoard(a)).hints[0].comments.map((c) => c.hidden)).toEqual([true]);
    expect((await getHintBoard(admin)).hints[0].comments.map((c) => c.hidden)).toEqual([true]);
    const [entry] = await owner<{ target_user_id: string }[]>`
      SELECT target_user_id FROM santa.audit_log WHERE action = 'hint.comment_hidden' AND actor_id = ${admin.id}`;
    expect(entry.target_user_id).toBe(a.id);

    await setHintHidden(admin, hint.id, true);
    await expect(addHintComment(b, hint.id, "Still here?", false)).rejects.toThrow("no longer on the board");
  });
});
