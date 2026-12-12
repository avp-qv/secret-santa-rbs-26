import "server-only";
import { z } from "zod";
import type { SessionUser } from "./auth/sessions";
import { writeAudit } from "./audit";
import { db } from "./db";
import { UserError } from "./errors";
import { assertMember } from "./guards";
import { hitRateLimit, RATE_LIMITS } from "./rate-limit";
import { multiLine } from "./text";

// The group chat: signed messages everyone can read and write, in every event
// state. It never touches the draw, so it can't reveal anything about it.

export const GROUP_MESSAGE_MAX = 500;
const SHOWN = 100;

export type GroupMessage = {
  id: string;
  body: string;
  createdAt: Date;
  author: { username: string; displayName: string };
  mine: boolean;
};

const bodySchema = z
  .string({ error: "Please write a message." })
  .transform(multiLine)
  .pipe(z.string().min(1, "Please write a message.").max(GROUP_MESSAGE_MAX, `Keep it under ${GROUP_MESSAGE_MAX} characters.`));

const idSchema = z.uuid();

/** The latest messages, oldest first, plus everyone who can be @mentioned. */
export async function getGroupChat(user: SessionUser): Promise<{ messages: GroupMessage[]; members: { username: string; displayName: string; isMe: boolean }[] }> {
  assertMember(user);
  const [rows, members] = await Promise.all([
    db()<{ id: string; body: string; createdAt: Date; authorId: string; username: string; displayName: string }[]>`
      SELECT m.id, m.body, m.created_at AS "createdAt", m.author_id AS "authorId", u.username, u.display_name AS "displayName"
      FROM group_messages m JOIN users u ON u.id = m.author_id
      ORDER BY m.created_at DESC, m.id DESC LIMIT ${SHOWN}`,
    db()<{ id: string; username: string; displayName: string }[]>`
      SELECT id, username, display_name AS "displayName" FROM users
      WHERE status = 'active' ORDER BY lower(display_name), username`,
  ]);
  return {
    messages: rows
      .reverse()
      .map((r) => ({ id: r.id, body: r.body, createdAt: r.createdAt, author: { username: r.username, displayName: r.displayName }, mine: r.authorId === user.id })),
    members: members.map(({ id, ...m }) => ({ ...m, isMe: id === user.id })),
  };
}

export async function sendGroupMessage(user: SessionUser, rawBody: unknown): Promise<void> {
  assertMember(user);
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Invalid message.");
  const r = await hitRateLimit(RATE_LIMITS.groupMessagePerMinute, user.id);
  if (!r.allowed) throw new UserError(`Slow down, chatterbox! Try again in ${r.retryAfterSeconds} seconds.`);
  await db()`INSERT INTO group_messages (author_id, body) VALUES (${user.id}, ${parsed.data})`;
}

/** Authors delete their own messages; admins delete anyone's (audited with the author, never the text). */
export async function deleteGroupMessage(user: SessionUser, rawId: unknown): Promise<void> {
  assertMember(user);
  const id = idSchema.safeParse(rawId);
  if (!id.success) throw new UserError("That message is already gone.");
  await db().begin(async (tx) => {
    const [row] = await tx<{ author_id: string; username: string }[]>`
      DELETE FROM group_messages m USING users u
      WHERE m.id = ${id.data} AND u.id = m.author_id AND (m.author_id = ${user.id} OR ${user.role === "admin"})
      RETURNING m.author_id, u.username`;
    if (!row) throw new UserError("That message is already gone.");
    if (row.author_id !== user.id) {
      await writeAudit(tx, { actor: user, action: "group.message_deleted", target: { id: row.author_id, username: row.username } });
    }
  });
}

/** A cheap fingerprint so the page refreshes only when the chat changes. */
export async function groupChatToken(user: SessionUser): Promise<string> {
  assertMember(user);
  const [r] = await db()<{ n: number; last: string }[]>`
    SELECT count(*)::int AS n, coalesce(max(created_at)::text, '') AS last FROM group_messages`;
  return `${r.n}:${r.last}`;
}
