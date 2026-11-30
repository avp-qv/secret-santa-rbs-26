import "server-only";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import type { SessionUser } from "./auth/sessions";
import { assignmentTag, currentKeyVersion, messageAad, open, seal } from "./crypto";
import { db } from "./db";
import { DRAWN_STATES, lockedEventState } from "./draw/state";
import { UserError } from "./errors";
import type { EventState } from "./event";
import { assertMember } from "./guards";
import { hitRateLimit, RATE_LIMITS, type RateLimitRule } from "./rate-limit";
import { multiLine, singleLine } from "./text";

// Anonymous messages, Child -> Santa.
//
// A message row points at an assignment row; it never names a sender or a
// recipient. The sender is "whoever is that row's Child" and the recipient
// "whoever is that row's Santa", both resolved server-side from the session.
// Bodies are encrypted. Senders get no delivery or read information.
//
// `assignment_version` records which Child wrote it: if a Santa's Child changes
// (drop-out / late join), the new Child must not see the old Child's messages,
// while the Santa still sees them, marked as from a previous Child.

export const MESSAGE_MAX = 1000;

export type SentMessage = { id: string; body: string; createdAt: Date; hidden: boolean };
export type InboxMessage = { id: string; body: string; createdAt: Date; isNew: boolean; fromPreviousChild: boolean; reported: boolean };

export type Outbox =
  | { kind: "not_drawn" }
  | { kind: "not_in_draw" }
  | { kind: "ok"; canSend: boolean; messages: SentMessage[] };

export type Inbox =
  | { kind: "not_drawn" }
  | { kind: "not_in_draw" }
  | { kind: "spin_first"; waiting: number }
  | { kind: "ok"; messages: InboxMessage[] };

const VIEW_STATES: readonly EventState[] = [...DRAWN_STATES, "revealed"];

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

async function limit(rule: RateLimitRule, user: SessionUser, message: string) {
  const r = await hitRateLimit(rule, user.id);
  if (!r.allowed) throw new UserError(message);
}

/** Sends a message from the caller to their Santa. The recipient cannot be chosen. */
export async function sendMessage(user: SessionUser, rawBody: unknown): Promise<void> {
  assertMember(user);
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Invalid message.");
  await limit(RATE_LIMITS.messagePerHour, user, "That's a lot of messages! Please wait a while before sending more.");
  await limit(RATE_LIMITS.messagePerDay, user, "You've reached today's message limit. Try again tomorrow.");

  await db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (state === "revealed") throw new UserError("Messaging has closed now that the Big Reveal has happened.");
    if (!DRAWN_STATES.includes(state) || !generationId) throw new UserError("Messages open once names are drawn.");
    const row = await rowFor(tx, "child", generationId, user, "share");
    if (!row) throw new UserError("You're not part of this draw, so you don't have a Santa to message.");

    const id = randomUUID();
    await tx`
      INSERT INTO messages (id, assignment_id, assignment_version, body_ct, key_version)
      VALUES (${id}, ${row.id}, ${row.version}, ${seal(parsed.data, messageAad(id))}, ${currentKeyVersion()})`;
  });
}

function decryptBody(m: { id: string; body_ct: Buffer; key_version: number }): string {
  return open(m.body_ct, messageAad(m.id), m.key_version);
}

/** What the caller has sent to their (current) Santa. No delivery or read status, by design. */
export async function getOutbox(user: SessionUser): Promise<Outbox> {
  assertMember(user);
  return db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (!VIEW_STATES.includes(state) || !generationId) return { kind: "not_drawn" };
    const row = await rowFor(tx, "child", generationId, user);
    if (!row) return { kind: "not_in_draw" };
    const rows = await tx<{ id: string; body_ct: Buffer; key_version: number; created_at: Date; hidden: boolean }[]>`
      SELECT id, body_ct, key_version, created_at, (hidden_at IS NOT NULL) AS hidden
      FROM messages WHERE assignment_id = ${row.id} AND assignment_version = ${row.version}
      ORDER BY created_at, id`;
    return {
      kind: "ok",
      canSend: DRAWN_STATES.includes(state),
      messages: rows.map((m) => ({ id: m.id, body: decryptBody(m), createdAt: m.created_at, hidden: m.hidden })),
    };
  });
}

/**
 * Messages from the caller's Child, newest last. Needs the spin first (so the
 * inbox can't spoil the reveal). Read-only: rendering (or prefetching) the
 * page must not mark anything read; the page calls `markInboxRead` once shown.
 */
export async function getInbox(user: SessionUser): Promise<Inbox> {
  assertMember(user);
  return db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (!VIEW_STATES.includes(state) || !generationId) return { kind: "not_drawn" };
    const row = await rowFor(tx, "santa", generationId, user);
    if (!row) return { kind: "not_in_draw" };

    if (row.spun_at === null && state !== "revealed") {
      const [{ n }] = await tx<{ n: number }[]>`
        SELECT count(*)::int AS n FROM messages WHERE assignment_id = ${row.id} AND hidden_at IS NULL`;
      return { kind: "spin_first", waiting: n };
    }

    const rows = await tx<
      { id: string; body_ct: Buffer; key_version: number; created_at: Date; read_at: Date | null; assignment_version: number; reported: boolean }[]
    >`
      SELECT m.id, m.body_ct, m.key_version, m.created_at, m.read_at, m.assignment_version,
             (r.id IS NOT NULL) AS reported
      FROM messages m LEFT JOIN message_reports r ON r.message_id = m.id
      WHERE m.assignment_id = ${row.id} AND m.hidden_at IS NULL
      ORDER BY m.created_at, m.id`;

    return {
      kind: "ok",
      messages: rows.map((m) => ({
        id: m.id,
        body: decryptBody(m),
        createdAt: m.created_at,
        isNew: m.read_at === null,
        fromPreviousChild: m.assignment_version !== row.version,
        reported: m.reported,
      })),
    };
  });
}

/** Marks the caller's inbox as read (only once they have spun, like reading it). */
export async function markInboxRead(user: SessionUser): Promise<void> {
  assertMember(user);
  await db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (!VIEW_STATES.includes(state) || !generationId) return;
    const row = await rowFor(tx, "santa", generationId, user);
    if (!row || (row.spun_at === null && state !== "revealed")) return;
    await tx`UPDATE messages SET read_at = now() WHERE assignment_id = ${row.id} AND read_at IS NULL AND hidden_at IS NULL`;
  });
}

/** Unread messages from the caller's Child (for the dashboard badge). */
export async function unreadCount(user: SessionUser): Promise<number> {
  assertMember(user);
  return db().begin(async (tx) => {
    const { state, generationId } = await lockedEventState(tx);
    if (!VIEW_STATES.includes(state) || !generationId) return 0;
    const row = await rowFor(tx, "santa", generationId, user);
    if (!row) return 0;
    const [{ n }] = await tx<{ n: number }[]>`
      SELECT count(*)::int AS n FROM messages
      WHERE assignment_id = ${row.id} AND read_at IS NULL AND hidden_at IS NULL`;
    return n;
  });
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
      WHERE assignment_id = ${row.id} AND assignment_version = ${row.version}`;
    return n;
  });
}

const idSchema = z.uuid();

/**
 * Flags a message in the caller's own inbox for admin review. Who reported is
 * not stored (it would reveal who received it).
 */
export async function reportMessage(user: SessionUser, messageId: unknown, rawReason: unknown): Promise<void> {
  assertMember(user);
  const id = idSchema.safeParse(messageId);
  if (!id.success) throw new UserError("That message no longer exists.");
  const reason = singleLine(typeof rawReason === "string" ? rawReason : "").slice(0, 500);
  await limit(RATE_LIMITS.reportPerHour, user, "Please wait a while before reporting more messages.");

  await db().begin(async (tx) => {
    const { generationId } = await lockedEventState(tx);
    const row = generationId ? await rowFor(tx, "santa", generationId, user) : undefined;
    const [msg] = row
      ? await tx<{ id: string }[]>`SELECT id FROM messages WHERE id = ${id.data} AND assignment_id = ${row.id}`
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
