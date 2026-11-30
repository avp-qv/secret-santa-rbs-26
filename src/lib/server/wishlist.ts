import "server-only";
import type postgres from "postgres";
import { z } from "zod";
import { writeAudit } from "./audit";
import type { SessionUser } from "./auth/sessions";
import { db } from "./db";
import { UserError } from "./errors";
import { assertAdmin, assertMember } from "./guards";
import { singleLine } from "./text";
import { PRIORITY_LABELS, type Priority } from "../wishlist-labels";

export const MAX_ITEMS = 3;

export type { Priority };

export type WishlistItem = {
  id: string;
  text: string;
  priority: Priority;
  hidden: boolean;
};

export type BoardEntry = {
  username: string;
  displayName: string;
  isRemote: boolean;
  isMe: boolean;
  items: WishlistItem[];
};

const NOT_FOUND = "That wishlist item no longer exists.";

const itemSchema = z.object({
  text: z
    .string({ error: "Please describe the item." })
    .transform(singleLine)
    .pipe(z.string().min(1, "Please describe the item.").max(200, "Keep it under 200 characters.")),
  priority: z.coerce
    .number()
    .int()
    .refine((n) => n in PRIORITY_LABELS, "Pick a priority."),
});

// No price field: the admins set one budget for everyone.
export type ItemInput = { text: unknown; priority: unknown };

function parseItem(input: ItemInput) {
  const parsed = itemSchema.safeParse(input);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Invalid item.");
  return parsed.data;
}

const idSchema = z.uuid();
function parseId(id: unknown): string {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) throw new UserError(NOT_FOUND);
  return parsed.data;
}

async function assertEditable(tx: postgres.TransactionSql): Promise<void> {
  const [s] = await tx<{ wishlist_locked: boolean }[]>`SELECT wishlist_locked FROM event_settings FOR SHARE`;
  if (s.wishlist_locked) throw new UserError("Wishlists are locked now, so they can't be changed.");
}

const itemColumns = (sql: postgres.Sql | postgres.TransactionSql) => sql`
  id, text, priority, (hidden_by_admin_at IS NOT NULL) AS hidden`;

export async function listMyItems(user: SessionUser): Promise<WishlistItem[]> {
  assertMember(user);
  const sql = db();
  return sql<WishlistItem[]>`
    SELECT ${itemColumns(sql)} FROM wishlist_items
    WHERE owner_id = ${user.id} ORDER BY sort_order, created_at`;
}

export async function addItem(user: SessionUser, input: ItemInput): Promise<void> {
  assertMember(user);
  const item = parseItem(input);
  await db().begin(async (tx) => {
    await assertEditable(tx);
    // Lock the owner's row so concurrent adds can't both pass the limit check.
    await tx`SELECT 1 FROM users WHERE id = ${user.id} FOR UPDATE`;
    const [{ n, next }] = await tx<{ n: number; next: number }[]>`
      SELECT count(*)::int AS n, coalesce(max(sort_order) + 1, 0)::int AS next
      FROM wishlist_items WHERE owner_id = ${user.id}`;
    if (n >= MAX_ITEMS) throw new UserError(`You can have up to ${MAX_ITEMS} wishes.`);
    await tx`
      INSERT INTO wishlist_items (owner_id, text, priority, sort_order)
      VALUES (${user.id}, ${item.text}, ${item.priority}, ${next})`;
  });
}

export async function updateItem(user: SessionUser, itemId: unknown, input: ItemInput): Promise<void> {
  assertMember(user);
  const id = parseId(itemId);
  const item = parseItem(input);
  await db().begin(async (tx) => {
    await assertEditable(tx);
    const updated = await tx`
      UPDATE wishlist_items
      SET text = ${item.text}, priority = ${item.priority}
      WHERE id = ${id} AND owner_id = ${user.id}`;
    if (updated.count === 0) throw new UserError(NOT_FOUND);
  });
}

export async function deleteItem(user: SessionUser, itemId: unknown): Promise<void> {
  assertMember(user);
  const id = parseId(itemId);
  await db().begin(async (tx) => {
    await assertEditable(tx);
    const deleted = await tx`DELETE FROM wishlist_items WHERE id = ${id} AND owner_id = ${user.id}`;
    if (deleted.count === 0) throw new UserError(NOT_FOUND);
  });
}

/** Moves one of the caller's items up or down by one place. */
export async function moveItem(user: SessionUser, itemId: unknown, direction: unknown): Promise<void> {
  assertMember(user);
  const id = parseId(itemId);
  if (direction !== "up" && direction !== "down") throw new UserError("Unknown direction.");
  await db().begin(async (tx) => {
    await assertEditable(tx);
    const rows = await tx<{ id: string }[]>`
      SELECT id FROM wishlist_items WHERE owner_id = ${user.id}
      ORDER BY sort_order, created_at FOR UPDATE`;
    const ids = rows.map((r) => r.id);
    const from = ids.indexOf(id);
    if (from === -1) throw new UserError(NOT_FOUND);
    const to = direction === "up" ? from - 1 : from + 1;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to], ids[from]];
    // Renumber the whole list densely, which also repairs any duplicate orders.
    await tx`
      UPDATE wishlist_items w SET sort_order = o.pos
      FROM unnest(${ids}::uuid[]) WITH ORDINALITY AS o(id, pos)
      WHERE w.id = o.id`;
  });
}

/**
 * Everyone's wishlists on one page (so no per-person URL ever appears in
 * request logs). Only approved members are shown. Items hidden by an admin are
 * left out for everyone except their owner and admins, who see them flagged.
 */
export async function listBoard(viewer: SessionUser): Promise<BoardEntry[]> {
  assertMember(viewer);
  const isAdmin = viewer.role === "admin";
  const rows = await db()<
    {
      user_id: string;
      username: string;
      display_name: string;
      is_remote: boolean;
      id: string | null;
      text: string | null;
      priority: Priority | null;
      hidden: boolean | null;
    }[]
  >`
    SELECT u.id AS user_id, u.username, u.display_name, u.is_remote,
           w.id, w.text, w.priority, (w.hidden_by_admin_at IS NOT NULL) AS hidden
    FROM users u
    LEFT JOIN wishlist_items w
      ON w.owner_id = u.id
     AND (w.hidden_by_admin_at IS NULL OR ${isAdmin} OR w.owner_id = ${viewer.id})
    WHERE u.status = 'active'
    ORDER BY lower(u.display_name), u.id, w.sort_order, w.created_at`;

  const byUser = new Map<string, BoardEntry>();
  for (const r of rows) {
    let entry = byUser.get(r.user_id);
    if (!entry) {
      entry = { username: r.username, displayName: r.display_name, isRemote: r.is_remote, isMe: r.user_id === viewer.id, items: [] };
      byUser.set(r.user_id, entry);
    }
    if (r.id) {
      entry.items.push({ id: r.id, text: r.text!, priority: r.priority!, hidden: r.hidden! });
    }
  }
  return [...byUser.values()];
}

export async function setItemHidden(admin: SessionUser, itemId: unknown, hidden: boolean): Promise<void> {
  assertAdmin(admin);
  const id = parseId(itemId);
  await db().begin(async (tx) => {
    const [row] = await tx<{ owner_id: string; username: string }[]>`
      UPDATE wishlist_items w
      SET hidden_by_admin_at = ${hidden ? tx`now()` : null}
      FROM users u
      WHERE w.id = ${id} AND u.id = w.owner_id
      RETURNING w.owner_id, u.username`;
    if (!row) throw new UserError(NOT_FOUND);
    await writeAudit(tx, {
      actor: admin,
      action: hidden ? "wishlist.item_hidden" : "wishlist.item_unhidden",
      target: { id: row.owner_id, username: row.username },
    });
  });
}

export async function setWishlistLocked(admin: SessionUser, locked: boolean): Promise<void> {
  assertAdmin(admin);
  await db().begin(async (tx) => {
    await tx`UPDATE event_settings SET wishlist_locked = ${locked}, updated_by = ${admin.id}`;
    await writeAudit(tx, { actor: admin, action: locked ? "wishlist.locked" : "wishlist.unlocked" });
  });
}
