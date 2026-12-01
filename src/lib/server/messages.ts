import "server-only";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import type { SessionUser } from "./auth/sessions";
import { assignmentTag, currentKeyVersion, messageAad, open, seal } from "./crypto";
import { db } from "./db";
import { DRAWN_STATES, lockedEventState, peekEvent } from "./draw/state";
import { UserError } from "./errors";
import type { EventState } from "./event";
import { assertMember } from "./guards";
import { hitRateLimit, peekRateLimit, RATE_LIMITS, type RateLimitRule } from "./rate-limit";
import { multiLine, singleLine } from "./text";

// Anonymous two-way messages between a Santa and their Child.
//
// A message row points at an assignment row; it never names a sender or a
// recipient. `from_santa` only says which side of that row wrote it: the row's
// Child (false) or the row's Santa (true). Both people are resolved server-side
// from the session. Bodies are encrypted. Senders get no delivery or read information.
//
// `assignment_version` records which Child the thread was with: if a Santa's Child
// changes (drop-out / late join), the new Child must not see the old thread, while
// the Santa still sees it, marked as from a previous Child.

export const MESSAGE_MAX = 1000;

/** "santa": the conversation with my Santa (I'm the Child). "child": with my Child (I'm the Santa). */
export type ThreadSide = "santa" | "child";
const sideSchema = z.enum(["santa", "child"], { error: "Unknown conversation." });

export type ThreadMessage = {
  id: string;
  body: string;
  createdAt: Date;
  mine: boolean;
  /** Only ever true for the other person's unread messages. */
  isNew: boolean;
  /** Only ever true for my own messages an admin has hidden. */
  hidden: boolean;
  fromPreviousChild: boolean;
  /** Only ever true for the other person's messages that I reported. */
  reported: boolean;
};

export type Thread =
  | { kind: "not_drawn" }
  | { kind: "not_in_draw" }
  | { kind: "spin_first"; waiting: number }
  | { kind: "ok"; canSend: boolean; messages: ThreadMessage[] };

const VIEW_STATES: readonly EventState[] = [...DRAWN_STATES, "revealed"];

/** The row a thread lives on: the caller is the row's Child (side "santa") or Santa (side "child"). */
const rowKindFor = (side: ThreadSide) => (side === "santa" ? "child" : "santa");

type Row = { id: string; version: number; spun_at: Date | null };

async function rowFor(
  tx: postgres.TransactionSql,
  kind: "santa" | "child",
  generationId: string,
  user: SessionUser,
  lock: "share" | "none" = "none",
): Promise<Row | undefined> {
  const tag = assignmentTag(kind, generationId, user.id);
  const column = kind === "santa" ? tx`santa_tag` : tx`child_tag`;
  const [row] = await tx<Row[]>`
    SELECT id, version, spun_at FROM assignments
    WHERE generation_id = ${generationId} AND ${column} = ${tag}
    ${lock === "share" ? tx`FOR SHARE` : tx``}`;
  return row;
}

const bodySchema = z
  .string({ error: "Please write a message." })
  .transform(multiLine)
  .pipe(z.string().min(1, "Please write a message.").max(MESSAGE_MAX, `Keep it under ${MESSAGE_MAX} characters.`));

const waitText = (seconds: number) => (seconds <= 90 * 60 ? `${Math.max(1, Math.ceil(seconds / 60))} min` : `${Math.ceil(seconds / 3600)} hours`);

async function limit(rule: RateLimitRule, user: SessionUser, message: string | ((wait: string) => string)) {
  const r = await hitRateLimit(rule, user.id);
  if (!r.allowed) throw new UserError(typeof message === "string" ? message : message(waitText(r.retryAfterSeconds)));
}

export type MessageQuota = { left: number; limit: number; window: "hour" | "day"; resetsInSeconds: number };

/** How many messages the caller can still send, from whichever limit (hour or day) is tighter. Shared by both chats. */
export async function messageQuota(user: SessionUser): Promise<MessageQuota> {
  assertMember(user);
  const [h, d] = await Promise.all([peekRateLimit(RATE_LIMITS.messagePerHour, user.id), peekRateLimit(RATE_LIMITS.messagePerDay, user.id)]);
  return d.remaining < h.remaining
    ? { left: d.remaining, limit: RATE_LIMITS.messagePerDay.limit, window: "day", resetsInSeconds: d.retryAfterSeconds }
    : { left: h.remaining, limit: RATE_LIMITS.messagePerHour.limit, window: "hour", resetsInSeconds: h.retryAfterSeconds };
}

/** Sends a message to the caller's Santa or Child. Only the side can be chosen, never a person. */
export async function sendMessage(user: SessionUser, rawBody: unknown, rawTo: unknown = "santa"): Promise<void> {
  assertMember(user);
  const to = sideSchema.safeParse(rawTo);
  if (!to.success) throw new UserError("Unknown conversation.");
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Invalid message.");
  await limit(RATE_LIMITS.messagePerHour, user, (wait) => `That's a lot of messages! You can send more in about ${wait}.`);
  await limit(RATE_LIMITS.messagePerDay, user, (wait) => `You've reached today's message limit. You can send more in about ${wait}.`);

  await db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (state === "revealed") throw new UserError("Messaging has closed now that the Big Reveal has happened.");
    if (!DRAWN_STATES.includes(state) || !generationId) throw new UserError("Messages open once names are drawn.");
    const row = await rowFor(tx, rowKindFor(to.data), generationId, user, "share");
    if (!row) throw new UserError(`You're not part of this draw, so you don't have a ${to.data === "santa" ? "Santa" : "Child"} to message.`);
    if (to.data === "child" && row.spun_at === null) throw new UserError("Spin the wheel first, then you can message your Child.");

    const id = randomUUID();
    await tx`
      INSERT INTO messages (id, assignment_id, assignment_version, from_santa, body_ct, key_version)
      VALUES (${id}, ${row.id}, ${row.version}, ${to.data === "child"}, ${seal(parsed.data, messageAad(id))}, ${currentKeyVersion()})`;
  });
}

function decryptBody(m: { id: string; body_ct: Buffer; key_version: number }): string {
  return open(m.body_ct, messageAad(m.id), m.key_version);
}

/**
 * One conversation, oldest first. With side "santa" the caller is the Child and
 * only sees the current version of the thread. With side "child" the caller is
 * the Santa: they need the spin first (so this can't spoil the reveal) and also
 * see earlier Children's messages, labelled. Messages an admin hid vanish for
 * their recipient and show as hidden to their sender. Read-only: rendering (or
 * prefetching) the page must not mark anything read; the page calls
 * `markThreadRead` once shown. Senders get no delivery or read information.
 */
export async function getThread(user: SessionUser, rawSide: ThreadSide): Promise<Thread> {
  assertMember(user);
  const side = sideSchema.parse(rawSide);
  const imChild = side === "santa";
  return db().begin(async (tx): Promise<Thread> => {
    const { state, generationId } = await lockedEventState(tx);
    if (!VIEW_STATES.includes(state) || !generationId) return { kind: "not_drawn" };
    const row = await rowFor(tx, rowKindFor(side), generationId, user);
    if (!row) return { kind: "not_in_draw" };

    if (!imChild && row.spun_at === null && state !== "revealed") {
      const [{ n }] = await tx<{ n: number }[]>`
        SELECT count(*)::int AS n FROM messages
        WHERE assignment_id = ${row.id} AND NOT from_santa AND hidden_at IS NULL`;
      return { kind: "spin_first", waiting: n };
    }

    const rows = await tx<
      { id: string; body_ct: Buffer; key_version: number; created_at: Date; read_at: Date | null; assignment_version: number; from_santa: boolean; hidden: boolean; reported: boolean }[]
    >`
      SELECT m.id, m.body_ct, m.key_version, m.created_at, m.read_at, m.assignment_version, m.from_santa,
             (m.hidden_at IS NOT NULL) AS hidden, (r.id IS NOT NULL) AS reported
      FROM messages m LEFT JOIN message_reports r ON r.message_id = m.id
      WHERE m.assignment_id = ${row.id} ${imChild ? tx`AND m.assignment_version = ${row.version}` : tx``}
      ORDER BY m.created_at, m.id`;

    return {
      kind: "ok",
      canSend: DRAWN_STATES.includes(state) && (imChild || row.spun_at !== null),
      messages: rows.flatMap((m) => {
        const mine = m.from_santa !== imChild;
        if (!mine && m.hidden) return [];
        return [
          {
            id: m.id,
            body: decryptBody(m),
            createdAt: m.created_at,
            mine,
            isNew: !mine && m.read_at === null,
            hidden: mine && m.hidden,
            fromPreviousChild: !imChild && m.assignment_version !== row.version,
            reported: !mine && m.reported,
          },
        ];
      }),
    };
  });
}

/** Marks the other person's messages in one of the caller's conversations as read (only once shown). */
export async function markThreadRead(user: SessionUser, rawSide: ThreadSide): Promise<void> {
  assertMember(user);
  const side = sideSchema.parse(rawSide);
  const imChild = side === "santa";
  await db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (!VIEW_STATES.includes(state) || !generationId) return;
    const row = await rowFor(tx, rowKindFor(side), generationId, user);
    if (!row || (!imChild && row.spun_at === null && state !== "revealed")) return;
    await tx`
      UPDATE messages SET read_at = now()
      WHERE assignment_id = ${row.id} AND from_santa = ${imChild} AND read_at IS NULL AND hidden_at IS NULL
        ${imChild ? tx`AND assignment_version = ${row.version}` : tx``}`;
  });
}

/** Unread messages from the caller's Santa and Child (for the header and dashboard badge). */
export async function unreadCount(user: SessionUser): Promise<number> {
  assertMember(user);
  const { state, generationId } = await peekEvent();
  if (!VIEW_STATES.includes(state) || !generationId) return 0;
  const [{ n }] = await db()<{ n: number }[]>`
    SELECT count(*)::int AS n FROM messages m JOIN assignments a ON a.id = m.assignment_id
    WHERE a.generation_id = ${generationId} AND m.read_at IS NULL AND m.hidden_at IS NULL AND (
      (a.santa_tag = ${assignmentTag("santa", generationId, user.id)} AND NOT m.from_santa)
      OR (a.child_tag = ${assignmentTag("child", generationId, user.id)} AND m.from_santa AND m.assignment_version = a.version)
    )`;
  return n;
}

/**
 * A cheap fingerprint of the caller's own conversations, so the page can poll
 * and refresh only when something changed. It is derived from rows the caller
 * can already see, and nothing in it identifies the other person.
 */
export async function threadsToken(user: SessionUser): Promise<string> {
  assertMember(user);
  const { state, generationId } = await peekEvent();
  if (!VIEW_STATES.includes(state) || !generationId) return "";
  const [[r], quota] = await Promise.all([
    db()<{ n: number; hidden: number; last: string }[]>`
      SELECT count(*)::int AS n, (count(*) FILTER (WHERE m.hidden_at IS NOT NULL))::int AS hidden,
             coalesce(max(m.created_at)::text, '') AS last
      FROM messages m JOIN assignments a ON a.id = m.assignment_id
      WHERE a.generation_id = ${generationId}
        AND (a.santa_tag = ${assignmentTag("santa", generationId, user.id)} OR a.child_tag = ${assignmentTag("child", generationId, user.id)})`,
    messageQuota(user),
  ]);
  // The remaining quota is part of the token so the page re-enables sending once a window resets.
  return `${r.n}:${r.hidden}:${r.last}:${quota.left}`;
}

/**
 * How many messages the caller has sent to their current Santa (for the
 * dashboard checklist). The same rows as the caller's own outbox, so it
 * tells them nothing they can't already see.
 */
export async function sentCount(user: SessionUser): Promise<number> {
  assertMember(user);
  return db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (!VIEW_STATES.includes(state) || !generationId) return 0;
    const row = await rowFor(tx, "child", generationId, user);
    if (!row) return 0;
    const [{ n }] = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM messages
      WHERE assignment_id = ${row.id} AND assignment_version = ${row.version} AND NOT from_santa`;
    return n;
  });
}

const idSchema = z.uuid();

/**
 * Flags a message the caller received (from their Child or their Santa) for
 * admin review. Who reported is not stored (it would reveal who received it).
 */
export async function reportMessage(user: SessionUser, messageId: unknown, rawReason: unknown): Promise<void> {
  assertMember(user);
  const id = idSchema.safeParse(messageId);
  if (!id.success) throw new UserError("That message no longer exists.");
  const reason = singleLine(typeof rawReason === "string" ? rawReason : "").slice(0, 500);
  await limit(RATE_LIMITS.reportPerHour, user, "Please wait a while before reporting more messages.");

  await db().begin(async (tx) => {
    const { generationId } = await lockedEventState(tx);
    const [msg] = generationId
      ? await tx<{ id: string }[]>`
          SELECT m.id FROM messages m JOIN assignments a ON a.id = m.assignment_id
          WHERE m.id = ${id.data} AND m.hidden_at IS NULL AND a.generation_id = ${generationId} AND (
            (a.santa_tag = ${assignmentTag("santa", generationId, user.id)} AND NOT m.from_santa)
            OR (a.child_tag = ${assignmentTag("child", generationId, user.id)} AND m.from_santa AND m.assignment_version = a.version)
          )`
      : [];
    if (!msg) throw new UserError("That message no longer exists.");
    await tx`
      INSERT INTO message_reports (message_id, reason) VALUES (${msg.id}, ${reason})
      ON CONFLICT (message_id) DO NOTHING`;
  });
}

export type Notice = { id: string; kind: "moderation_warning"; createdAt: Date };

/** Unseen private notices for the caller (e.g. a moderation warning). */
export async function getNotices(user: SessionUser): Promise<Notice[]> {
  assertMember(user);
  return db()<Notice[]>`
    SELECT id, kind, created_at AS "createdAt" FROM user_notices
    WHERE user_id = ${user.id} AND seen_at IS NULL AND kind = 'moderation_warning'
    ORDER BY created_at`;
}

export async function dismissNotice(user: SessionUser, noticeId: unknown): Promise<void> {
  assertMember(user);
  const id = idSchema.safeParse(noticeId);
  if (!id.success) return;
  await db()`UPDATE user_notices SET seen_at = now() WHERE id = ${id.data} AND user_id = ${user.id} AND seen_at IS NULL`;
}
