import "server-only";
import type postgres from "postgres";
import { z } from "zod";
import { writeAudit } from "../audit";
import { displayNameSchema, usernameSchema } from "../auth/accounts";
import { assignmentTag } from "../crypto";
import { db } from "../db";
import { UserError } from "../errors";
import { assertAdmin } from "../guards";
import { generateTempPassword, hashPassword } from "../password";
import { revokeAllSessions, type SessionUser } from "../auth/sessions";
import { discardImages } from "../wish-images";

export type Person = {
  id: string;
  username: string;
  displayName: string;
  role: "participant" | "admin";
  status: "pending" | "active" | "disabled";
  isRemote: boolean;
  createdAt: Date;
  /** Whether they are in the current draw; null before names are drawn. Public information. */
  inDraw: boolean | null;
};

// Before the draw, people can be added and removed freely. Afterwards, changes
// to who is in the draw must go through the drop-out / late-join tools, which
// re-link the assignment cycle.
const PRE_DRAW_STATES = ["registration_open", "registration_closed"];

const idSchema = z.uuid();

async function loadTarget(tx: postgres.TransactionSql, userId: unknown) {
  const id = idSchema.safeParse(userId);
  if (!id.success) throw new UserError("Unknown person.");
  const [target] = await tx<{ id: string; username: string; role: string; status: string }[]>`
    SELECT id, username, role, status FROM users WHERE id = ${id.data} FOR UPDATE`;
  if (!target) throw new UserError("Unknown person.");
  return target;
}

async function assertPreDraw(tx: postgres.TransactionSql, what: string) {
  const [s] = await tx<{ state: string }[]>`SELECT state FROM event_settings FOR SHARE`;
  if (!PRE_DRAW_STATES.includes(s.state)) {
    throw new UserError(`Names have been drawn, so ${what} must use the drop-out / late-join tools.`);
  }
}

/** Everyone, for the admin people list. Deliberately no login or activity data. */
export async function listPeople(actor: SessionUser): Promise<Person[]> {
  assertAdmin(actor);
  const sql = db();
  const people = await sql<Omit<Person, "inDraw">[]>`
    SELECT id, username, display_name AS "displayName", role, status,
           is_remote AS "isRemote", created_at AS "createdAt"
    FROM users
    ORDER BY (status = 'pending') DESC, lower(display_name)`;
  const [gen] = await sql<{ id: string }[]>`SELECT id FROM generations WHERE status = 'active'`;
  if (!gen) return people.map((p) => ({ ...p, inDraw: null }));
  const tags = new Set(
    (await sql<{ santa_tag: Buffer }[]>`SELECT santa_tag FROM assignments WHERE generation_id = ${gen.id}`).map((r) =>
      r.santa_tag.toString("base64"),
    ),
  );
  return people.map((p) => ({ ...p, inDraw: tags.has(assignmentTag("santa", gen.id, p.id).toString("base64")) }));
}

/**
 * Creates an account for someone (e.g. a late joiner, once signup has closed).
 * It starts pending, with a one-time temporary password that is returned once.
 */
export async function createAccount(
  actor: SessionUser,
  input: { username: unknown; displayName: unknown; isRemote?: unknown },
): Promise<{ tempPassword: string; username: string }> {
  assertAdmin(actor);
  const username = usernameSchema.safeParse(input.username);
  if (!username.success) throw new UserError(username.error.issues[0]?.message ?? "Invalid username.");
  const displayName = displayNameSchema.safeParse(input.displayName);
  if (!displayName.success) throw new UserError(displayName.error.issues[0]?.message ?? "Invalid name.");
  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  try {
    return await db().begin(async (tx) => {
      const [row] = await tx<{ id: string }[]>`
        INSERT INTO users (username, display_name, password_hash, must_change_password, status, is_remote)
        VALUES (${username.data}, ${displayName.data}, ${passwordHash}, true, 'pending', ${input.isRemote === true})
        RETURNING id`;
      await writeAudit(tx, { actor, action: "user.created", target: { id: row.id, username: username.data } });
      return { tempPassword, username: username.data };
    });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw new UserError("That username is taken.");
    throw err;
  }
}

/**
 * Deletes an account and its wishlist. Not for admins or yourself, and not for
 * someone who is in the current draw (drop them out first).
 */
export async function deleteAccount(actor: SessionUser, userId: unknown, typedUsername: unknown): Promise<void> {
  assertAdmin(actor);
  const imageKeys = await db().begin(async (tx) => {
    const target = await loadTarget(tx, userId);
    if (target.id === actor.id) throw new UserError("You can't delete your own account.");
    if (target.role === "admin") throw new UserError("Admin accounts can't be deleted here.");
    if (typedUsername !== target.username) throw new UserError(`Type ${target.username} to confirm.`);
    const [gen] = await tx<{ id: string }[]>`SELECT id FROM generations WHERE status = 'active' FOR SHARE`;
    if (gen) {
      const tag = assignmentTag("santa", gen.id, target.id);
      const [row] = await tx`SELECT 1 FROM assignments WHERE generation_id = ${gen.id} AND santa_tag = ${tag}`;
      if (row) throw new UserError("They're in the current draw. Use “Drop out” first.");
    }
    const images = await tx<{ key: string }[]>`
      SELECT i.key FROM wishlist_images i JOIN wishlist_items w ON w.id = i.item_id WHERE w.owner_id = ${target.id}`;
    const thanks = await tx<{ key: string }[]>`SELECT i.key FROM thanks_images i JOIN thanks_notes t ON t.id = i.note_id WHERE t.author_id = ${target.id}`;
    await tx`DELETE FROM users WHERE id = ${target.id}`;
    await writeAudit(tx, { actor, action: "user.deleted", target });
    return [...images, ...thanks].map((r) => r.key);
  });
  // Their wishlist went with the account; now its pictures go from the bucket.
  await discardImages(imageKeys);
}

export async function approveUser(actor: SessionUser, userId: unknown): Promise<void> {
  assertAdmin(actor);
  await db().begin(async (tx) => {
    const target = await loadTarget(tx, userId);
    if (target.status !== "pending") throw new UserError("That account is not waiting for approval.");
    await assertPreDraw(tx, "adding people");
    await tx`
      UPDATE users SET status = 'active', approved_at = now(), approved_by = ${actor.id}
      WHERE id = ${target.id}`;
    await writeAudit(tx, { actor, action: "user.approved", target });
  });
}

export async function disableUser(actor: SessionUser, userId: unknown): Promise<void> {
  assertAdmin(actor);
  await db().begin(async (tx) => {
    const target = await loadTarget(tx, userId);
    if (target.id === actor.id) throw new UserError("You can't disable your own account.");
    if (target.role === "admin") throw new UserError("Admin accounts can't be disabled here.");
    if (target.status === "disabled") throw new UserError("That account is already disabled.");
    if (target.status === "active") await assertPreDraw(tx, "removing people");
    await tx`UPDATE users SET status = 'disabled' WHERE id = ${target.id}`;
    await revokeAllSessions(target.id, tx);
    await writeAudit(tx, { actor, action: "user.disabled", target });
  });
}

export async function enableUser(actor: SessionUser, userId: unknown): Promise<void> {
  assertAdmin(actor);
  await db().begin(async (tx) => {
    const target = await loadTarget(tx, userId);
    if (target.status !== "disabled") throw new UserError("That account is not disabled.");
    await assertPreDraw(tx, "adding people");
    await tx`UPDATE users SET status = 'active' WHERE id = ${target.id}`;
    await writeAudit(tx, { actor, action: "user.enabled", target });
  });
}

/**
 * Sets a one-time temporary password and returns it (shown once to the admin).
 * The user is logged out everywhere and must choose a new password at next
 * login before they can see anything, so an admin cannot quietly use the
 * temporary password to peek at someone's Child without locking them out.
 */
export async function resetPassword(actor: SessionUser, userId: unknown): Promise<{ tempPassword: string; username: string }> {
  assertAdmin(actor);
  const tempPassword = generateTempPassword();
  const passwordHash = await hashPassword(tempPassword);
  return db().begin(async (tx) => {
    const target = await loadTarget(tx, userId);
    if (target.id === actor.id) throw new UserError("Use “Change password” for your own account.");
    await tx`
      UPDATE users
      SET password_hash = ${passwordHash}, must_change_password = true, password_reset_at = now()
      WHERE id = ${target.id}`;
    await revokeAllSessions(target.id, tx);
    await writeAudit(tx, { actor, action: "user.password_reset", target });
    return { tempPassword, username: target.username };
  });
}
