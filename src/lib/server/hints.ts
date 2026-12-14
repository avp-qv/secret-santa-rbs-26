import "server-only";
import { z } from "zod";
import type { SessionUser } from "./auth/sessions";
import { writeAudit } from "./audit";
import { hintSenderTag } from "./crypto";
import { db } from "./db";
import { getSpinStatus, spunChildId } from "./draw/mission";
import { hintAuthorsIfRevealed } from "./draw/reveal";
import { DRAWN_STATES, lockedEventState, peekEvent } from "./draw/state";
import { UserError } from "./errors";
import type { EventState } from "./event";
import { assertAdmin, assertMember } from "./guards";
import { hitRateLimit, RATE_LIMITS, type RateLimitRule } from "./rate-limit";
import { mentionedUsernames } from "../mentions";
import { multiLine } from "./text";

// The Hint Board: Santas post clues about themselves for their own Child, and
// every member reads every hint.
//
// A hint row names its recipient (shown on the board anyway) but never its
// sender. `sender_tag` is a keyed, per-generation HMAC of the sender's id that
// only lets the server find the caller's own hints. Nothing returned from here
// to other people says who wrote a hint: the board carries no sender field, no
// "mine" flag and only an hour-rounded time. Posting takes the sender from the
// session and is accepted only for the sender's own Child, after their spin.
// Only the Big Reveal (when every pairing goes public anyway) unmasks authors.
//
// Comments under a hint are signed (they name their author, like any chat
// between teammates) and can @mention people. A guess is a comment that
// mentions a suspect; nothing here ever says whether a guess is right.

export const HINT_MAX = 250;
/** Hints one Santa can have at once, hidden ones included (deleting one frees a slot). */
export const HINTS_PER_SANTA = 10;
export const COMMENT_MAX = 300;

const VIEW_STATES: readonly EventState[] = [...DRAWN_STATES, "revealed"];

export type HintComment = {
  id: string;
  authorName: string;
  /** For the author's avatar colour and "(you)". */
  authorUsername: string;
  body: string;
  isGuess: boolean;
  createdAt: Date;
  /** The top-level comment this replies to, or null. */
  parentId: string | null;
  /** The caller wrote it (comments are signed, so this reveals nothing). */
  mine: boolean;
  /** Only admins and the comment's author ever get true. */
  hidden: boolean;
};

export type MyHint = {
  id: string;
  /** The recipient's username: the in-page filter key (no user ids reach the browser). */
  recipient: string;
  recipientName: string;
  body: string;
  /** Rounded down to the hour, so an exact time can't point at whoever was typing then. */
  postedHour: Date;
  /** Only admins (who still see hidden hints) and the hint's own sender ever get true. */
  hidden: boolean;
};

export type BoardHint = MyHint & {
  /** Oldest first. */
  comments: HintComment[];
  /** Who wrote it: always null until the Big Reveal unmasks every hint. */
  author: { username: string; displayName: string } | null;
};

export type HintPosting =
  | { open: true }
  | { open: false; reason: "not_drawn" | "not_in_draw" | "spin_first" | "closed" };

export type HintBoard = {
  /** Newest first. */
  hints: BoardHint[];
  /** Every active member, for the filter and the recipient list. */
  members: { username: string; displayName: string; isMe: boolean }[];
  posting: HintPosting;
  /** The caller's own hints. Shown only to them, tucked away in the posting dialog. */
  mine: MyHint[];
  /** The Big Reveal has happened: the hints carry their authors. */
  revealed: boolean;
};

const bodySchema = z
  .string({ error: "Please write a hint." })
  .transform(multiLine)
  .pipe(z.string().min(1, "Please write a hint.").max(HINT_MAX, `Keep it under ${HINT_MAX} characters.`));

const recipientSchema = z.string({ error: "Choose who the hint is for." }).trim().min(1, "Choose who the hint is for.").max(64);

const waitText = (seconds: number) => (seconds <= 90 * 60 ? `${Math.max(1, Math.ceil(seconds / 60))} min` : `${Math.ceil(seconds / 3600)} hours`);

async function limit(rule: RateLimitRule, user: SessionUser, message: (wait: string) => string) {
  const r = await hitRateLimit(rule, user.id);
  if (!r.allowed) throw new UserError(message(waitText(r.retryAfterSeconds)));
}

async function postingStatus(user: SessionUser, state: EventState): Promise<HintPosting> {
  if (state === "revealed") return { open: false, reason: "closed" };
  if (!DRAWN_STATES.includes(state)) return { open: false, reason: "not_drawn" };
  const spin = await getSpinStatus(user);
  if (spin === "not_drawn") return { open: false, reason: "not_drawn" };
  if (spin === "not_in_draw") return { open: false, reason: "not_in_draw" };
  return spin === "spun" ? { open: true } : { open: false, reason: "spin_first" };
}

/** Everything the Hint Board page needs. Hidden hints are left out, except for admins (flagged). */
export async function getHintBoard(user: SessionUser): Promise<HintBoard> {
  assertMember(user);
  const isAdmin = user.role === "admin";
  const { state, generationId } = await peekEvent();
  const gen = VIEW_STATES.includes(state) ? generationId : null;

  const [members, hints, comments, mine, posting] = await Promise.all([
    db()<{ username: string; displayName: string; id: string }[]>`
      SELECT id, username, display_name AS "displayName" FROM users
      WHERE status = 'active' ORDER BY lower(display_name), username`,
    gen
      ? db()<MyHint[]>`
          SELECT h.id, u.username AS recipient, u.display_name AS "recipientName", h.body,
                 date_trunc('hour', h.created_at, 'Asia/Kolkata') AS "postedHour", (h.hidden_at IS NOT NULL) AS hidden
          FROM hints h JOIN users u ON u.id = h.recipient_id
          WHERE h.generation_id = ${gen} AND u.status = 'active' ${isAdmin ? db()`` : db()`AND h.hidden_at IS NULL`}
          ORDER BY h.created_at DESC, h.id`
      : [],
    gen
      ? db()<(HintComment & { hintId: string })[]>`
          SELECT c.id, c.hint_id AS "hintId", u.display_name AS "authorName", u.username AS "authorUsername",
                 c.body, c.is_guess AS "isGuess", c.created_at AS "createdAt", c.parent_id AS "parentId",
                 (c.author_id = ${user.id}) AS mine, (c.hidden_at IS NOT NULL) AS hidden
          FROM hint_comments c JOIN hints h ON h.id = c.hint_id JOIN users u ON u.id = c.author_id
          WHERE h.generation_id = ${gen} ${isAdmin ? db()`` : db()`AND (c.hidden_at IS NULL OR c.author_id = ${user.id})`}
          ORDER BY c.created_at, c.id`
      : [],
    gen
      ? db()<MyHint[]>`
          SELECT h.id, u.username AS recipient, u.display_name AS "recipientName", h.body,
                 date_trunc('hour', h.created_at, 'Asia/Kolkata') AS "postedHour", (h.hidden_at IS NOT NULL) AS hidden
          FROM hints h JOIN users u ON u.id = h.recipient_id
          WHERE h.generation_id = ${gen} AND h.sender_tag = ${hintSenderTag(gen, user.id)} AND u.status = 'active'
          ORDER BY h.created_at DESC, h.id`
      : [],
    postingStatus(user, state),
  ]);

  const byHint = new Map<string, HintComment[]>();
  for (const { hintId, ...c } of comments) byHint.set(hintId, [...(byHint.get(hintId) ?? []), c]);
  const authors = state === "revealed" ? await hintAuthorsIfRevealed() : new Map<string, string>();
  const authorIds = [...new Set(authors.values())];
  const people = authorIds.length
    ? new Map(
        (await db()<{ id: string; username: string; displayName: string }[]>`
          SELECT id, username, display_name AS "displayName" FROM users WHERE id = ANY(${authorIds}::uuid[])`).map(({ id, ...p }) => [id, p]),
      )
    : new Map<string, { username: string; displayName: string }>();
  return {
    hints: hints.map((h) => ({ ...h, comments: byHint.get(h.id) ?? [], author: people.get(authors.get(h.id) ?? "") ?? null })),
    members: members.map(({ id, ...m }) => ({ ...m, isMe: id === user.id })),
    posting,
    mine: [...mine],
    revealed: state === "revealed",
  };
}

/**
 * Posts a hint. The sender is the session user; the recipient must be their own
 * Child. The spin is checked before the recipient, so trying names can never
 * tell someone who their Child is before they have spun.
 */
export async function postHint(user: SessionUser, rawRecipient: unknown, rawBody: unknown): Promise<void> {
  assertMember(user);
  const recipient = recipientSchema.safeParse(rawRecipient);
  if (!recipient.success) throw new UserError(recipient.error.issues[0]?.message ?? "Choose who the hint is for.");
  const body = bodySchema.safeParse(rawBody);
  if (!body.success) throw new UserError(body.error.issues[0]?.message ?? "Invalid hint.");
  await limit(RATE_LIMITS.hintPerHour, user, (wait) => `That's a lot of hints! You can drop more in about ${wait}.`);
  await limit(RATE_LIMITS.hintPerDay, user, (wait) => `You've reached today's hint limit. You can drop more in about ${wait}.`);

  await db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (state === "revealed") throw new UserError("The Hint Board has closed now that the Big Reveal has happened.");
    if (!DRAWN_STATES.includes(state) || !generationId) throw new UserError("Hints open once names are drawn.");

    const [target] = await tx<{ id: string }[]>`
      SELECT id FROM users WHERE username = ${recipient.data} AND status = 'active'`;
    if (!target) throw new UserError("Choose someone from the list.");
    if (target.id === user.id) throw new UserError("You can't drop a hint for yourself.");

    const mine = await spunChildId(tx, user, generationId);
    if (mine.kind === "not_in_draw") throw new UserError("You're not part of this draw, so you have no Child to drop hints for.");
    if (mine.kind === "spin_first") throw new UserError("Spin the wheel on My Mission first, then you can drop hints for your Child.");
    if (mine.childId !== target.id) throw new UserError("You can only drop hints for your own Child (see My Mission).");

    const tag = hintSenderTag(generationId, user.id);
    const [{ n }] = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM hints
      WHERE generation_id = ${generationId} AND sender_tag = ${tag}`;
    if (n >= HINTS_PER_SANTA) throw new UserError(`You've already dropped ${HINTS_PER_SANTA} hints. Delete one to drop another.`);

    const inserted = await tx`
      INSERT INTO hints (generation_id, recipient_id, sender_tag, body)
      VALUES (${generationId}, ${target.id}, ${tag}, ${body.data})
      ON CONFLICT (generation_id, sender_tag, body) DO NOTHING
      RETURNING id`;
    if (inserted.length === 0) throw new UserError("You've already dropped that exact hint.");
  });
}

const idSchema = z.uuid();

/** Deletes one of the caller's own hints. Anyone else's hint looks the same as one that's gone. */
export async function deleteMyHint(user: SessionUser, rawId: unknown): Promise<void> {
  assertMember(user);
  const id = idSchema.safeParse(rawId);
  const { generationId } = await peekEvent();
  if (!id.success || !generationId) throw new UserError("That hint is already gone.");
  const deleted = await db()`
    DELETE FROM hints
    WHERE id = ${id.data} AND generation_id = ${generationId} AND sender_tag = ${hintSenderTag(generationId, user.id)}
    RETURNING id`;
  if (deleted.length === 0) throw new UserError("That hint is already gone.");
}

/** Admins hide (or restore) a hint. Audited without the text, the recipient or anything about the sender. */
export async function setHintHidden(admin: SessionUser, rawId: unknown, hidden: boolean): Promise<void> {
  assertAdmin(admin);
  const id = idSchema.safeParse(rawId);
  if (!id.success) throw new UserError("That hint is already gone.");
  await db().begin(async (tx) => {
    const updated = await tx`
      UPDATE hints SET hidden_at = ${hidden ? tx`now()` : null} WHERE id = ${id.data} RETURNING id`;
    if (updated.length === 0) throw new UserError("That hint is already gone.");
    await writeAudit(tx, { actor: admin, action: hidden ? "hint.hidden" : "hint.unhidden" });
  });
}

/**
 * A fingerprint of the board, so an open page can poll and refresh only when
 * something changed. It is a hash: no time or id leaves the database through it.
 */
export async function hintBoardToken(user: SessionUser): Promise<string> {
  assertMember(user);
  const { state, generationId } = await peekEvent();
  if (!VIEW_STATES.includes(state) || !generationId) return state;
  const [r] = await db()<{ hints: string | null; comments: string | null }[]>`
    SELECT
      (SELECT md5(string_agg(id::text || ':' || (hidden_at IS NOT NULL)::text, ',' ORDER BY id))
       FROM hints WHERE generation_id = ${generationId}) AS hints,
      (SELECT md5(string_agg(c.id::text || ':' || (c.hidden_at IS NOT NULL)::text, ',' ORDER BY c.id))
       FROM hint_comments c JOIN hints h ON h.id = c.hint_id WHERE h.generation_id = ${generationId}) AS comments`;
  return `${state}:${r.hints ?? ""}:${r.comments ?? ""}`;
}

const commentSchema = z
  .string({ error: "Please write a comment." })
  .transform(multiLine)
  .pipe(z.string().min(1, "Please write a comment.").max(COMMENT_MAX, `Keep it under ${COMMENT_MAX} characters.`));

/**
 * Adds a signed comment (or guess) under a hint anyone can see. A guess must
 * @mention a suspect other than the hint's own recipient.
 */
export async function addHintComment(user: SessionUser, rawHintId: unknown, rawBody: unknown, isGuess: boolean, rawParentId: unknown = null): Promise<void> {
  assertMember(user);
  const parentInput = rawParentId ? idSchema.safeParse(rawParentId) : null;
  if (parentInput && !parentInput.success) throw new UserError("That comment is already gone.");
  const hintId = idSchema.safeParse(rawHintId);
  if (!hintId.success) throw new UserError("That hint is no longer on the board.");
  const body = commentSchema.safeParse(rawBody);
  if (!body.success) throw new UserError(body.error.issues[0]?.message ?? "Invalid comment.");
  await limit(RATE_LIMITS.hintCommentPerHour, user, (wait) => `That's a lot of comments! You can post more in about ${wait}.`);
  await limit(RATE_LIMITS.hintCommentPerDay, user, (wait) => `You've reached today's comment limit. You can post more in about ${wait}.`);

  await db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (!VIEW_STATES.includes(state) || !generationId) throw new UserError("That hint is no longer on the board.");
    const [hint] = await tx<{ recipient: string }[]>`
      SELECT u.username AS recipient FROM hints h JOIN users u ON u.id = h.recipient_id
      WHERE h.id = ${hintId.data} AND h.generation_id = ${generationId} AND h.hidden_at IS NULL AND u.status = 'active'
      FOR SHARE OF h`;
    if (!hint) throw new UserError("That hint is no longer on the board.");

    // Replies to replies attach to the top-level comment.
    let parentId: string | null = null;
    if (parentInput?.success) {
      const [parent] = await tx<{ id: string }[]>`
        SELECT COALESCE(parent_id, id) AS id FROM hint_comments
        WHERE id = ${parentInput.data} AND hint_id = ${hintId.data} AND hidden_at IS NULL`;
      if (!parent) throw new UserError("That comment is already gone.");
      parentId = parent.id;
    }

    if (isGuess) {
      const active = new Set(
        (await tx<{ username: string }[]>`SELECT username FROM users WHERE status = 'active'`).map((u) => u.username),
      );
      const suspects = mentionedUsernames(body.data, (u) => active.has(u)).filter((u) => u !== hint.recipient);
      if (suspects.length === 0) throw new UserError("Mention who you think their Santa is, like @name.");
    }

    // A double click or a retry posts once.
    const [dup] = await tx`
      SELECT 1 FROM hint_comments
      WHERE hint_id = ${hintId.data} AND author_id = ${user.id} AND body = ${body.data}
        AND parent_id IS NOT DISTINCT FROM ${parentId}::uuid AND created_at > now() - interval '10 minutes'`;
    if (dup) throw new UserError("You've just posted that.");

    await tx`
      INSERT INTO hint_comments (hint_id, author_id, is_guess, body, parent_id)
      VALUES (${hintId.data}, ${user.id}, ${isGuess}, ${body.data}, ${parentId})`;
  });
}

/** Deletes one of the caller's own comments. */
export async function deleteMyHintComment(user: SessionUser, rawId: unknown): Promise<void> {
  assertMember(user);
  const id = idSchema.safeParse(rawId);
  if (!id.success) throw new UserError("That comment is already gone.");
  const deleted = await db()`DELETE FROM hint_comments WHERE id = ${id.data} AND author_id = ${user.id} RETURNING id`;
  if (deleted.length === 0) throw new UserError("That comment is already gone.");
}

/** Admins hide (or restore) a comment. Audited with its author, never its text. */
export async function setHintCommentHidden(admin: SessionUser, rawId: unknown, hidden: boolean): Promise<void> {
  assertAdmin(admin);
  const id = idSchema.safeParse(rawId);
  if (!id.success) throw new UserError("That comment is already gone.");
  await db().begin(async (tx) => {
    const [row] = await tx<{ author_id: string; username: string }[]>`
      UPDATE hint_comments c SET hidden_at = ${hidden ? tx`now()` : null}
      FROM users u WHERE c.id = ${id.data} AND u.id = c.author_id
      RETURNING c.author_id, u.username`;
    if (!row) throw new UserError("That comment is already gone.");
    await writeAudit(tx, {
      actor: admin,
      action: hidden ? "hint.comment_hidden" : "hint.comment_unhidden",
      target: { id: row.author_id, username: row.username },
    });
  });
}

/**
 * Admins delete a hint for good (e.g. it names the Santa or is rude), with its
 * comments. Audited without the text, the recipient or anything about the sender.
 */
export async function adminDeleteHint(admin: SessionUser, rawId: unknown): Promise<void> {
  assertAdmin(admin);
  const id = idSchema.safeParse(rawId);
  if (!id.success) throw new UserError("That hint is already gone.");
  await db().begin(async (tx) => {
    const deleted = await tx`DELETE FROM hints WHERE id = ${id.data} RETURNING id`;
    if (deleted.length === 0) throw new UserError("That hint is already gone.");
    await writeAudit(tx, { actor: admin, action: "hint.deleted" });
  });
}

/** Admins delete anyone's comment for good. Audited with its author, never its text. */
export async function adminDeleteHintComment(admin: SessionUser, rawId: unknown): Promise<void> {
  assertAdmin(admin);
  const id = idSchema.safeParse(rawId);
  if (!id.success) throw new UserError("That comment is already gone.");
  await db().begin(async (tx) => {
    const [row] = await tx<{ author_id: string; username: string }[]>`
      DELETE FROM hint_comments c USING users u
      WHERE c.id = ${id.data} AND u.id = c.author_id
      RETURNING c.author_id, u.username`;
    if (!row) throw new UserError("That comment is already gone.");
    await writeAudit(tx, { actor: admin, action: "hint.comment_deleted", target: { id: row.author_id, username: row.username } });
  });
}
