import "server-only";
import type postgres from "postgres";
import { z } from "zod";
import { writeAudit } from "./audit";
import type { SessionUser } from "./auth/sessions";
import { db } from "./db";
import { UserError } from "./errors";
import { assertAdmin, assertMember } from "./guards";
import { multiLine, singleLine } from "./text";
import { PRIORITY_LABELS, type Priority } from "../wishlist-labels";
import { MAX_IMAGES } from "../wish-image";
import { MAX_LINKS, MAX_NOTE, normaliseLink } from "../wishlist-links";
import { discardImages, keyFromImageName, readImageUploads, storeImage, wishImagePath, type StoredImage } from "./wish-images";

export const MAX_ITEMS = 3;

export type { Priority };

export type WishlistItem = {
  id: string;
  text: string;
  priority: Priority;
  /** Optional shop links (http/https only), e.g. the same item on two sites. */
  links: string[];
  note: string | null;
  /** Where the optional pictures (up to MAX_IMAGES, in order) are shown from. */
  images: string[];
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
  links: z
    .array(z.unknown())
    .optional()
    .transform((xs = []) => xs.map((x) => (typeof x === "string" ? x.trim() : "")).filter(Boolean))
    .pipe(z.array(z.string()).max(MAX_LINKS, `Add up to ${MAX_LINKS} links.`))
    .transform((xs, ctx) => {
      const out: string[] = [];
      for (const x of xs) {
        const href = normaliseLink(x);
        if (!href) {
          ctx.addIssue({ code: "custom", message: "One of the links doesn't look right. Paste the full web address, like https://www.nike.com/…" });
          return z.NEVER;
        }
        if (!out.includes(href)) out.push(href);
      }
      return out;
    }),
  note: z
    .unknown()
    .transform((x) => (typeof x === "string" ? multiLine(x) : ""))
    .pipe(z.string().max(MAX_NOTE, `Keep the note under ${MAX_NOTE} characters.`))
    .transform((s) => s || null),
});

// No price field: the admins set one budget for everyone. Links, note and pictures are optional.
// `images` are new uploads (already shrunk by the browser), added after the kept ones;
// `removeImages` names saved pictures to drop (by their /wish-image/<name>).
export type ItemInput = {
  text: unknown;
  priority: unknown;
  links?: unknown[];
  note?: unknown;
  images?: unknown[];
  removeImages?: unknown[];
};

function parseItem(input: ItemInput) {
  const parsed = itemSchema.safeParse({ ...input, links: input.links ?? [], note: input.note ?? null });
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

/** A wish's picture keys, in order (an empty array when it has none). */
const imageKeysOf = (sql: postgres.Sql | postgres.TransactionSql, itemId: postgres.Fragment) => sql`
  coalesce((SELECT array_agg(i.key ORDER BY i.position) FROM wishlist_images i WHERE i.item_id = ${itemId}), '{}')`;

const imagePaths = (keys: string[]) => keys.map(wishImagePath).filter((p): p is string => p !== null);

export async function listMyItems(user: SessionUser): Promise<WishlistItem[]> {
  assertMember(user);
  const sql = db();
  const rows = await sql<(Omit<WishlistItem, "images"> & { image_keys: string[] })[]>`
    SELECT w.id, w.text, w.priority, w.links, w.note, ${imageKeysOf(sql, sql`w.id`)} AS image_keys,
           (w.hidden_by_admin_at IS NOT NULL) AS hidden
    FROM wishlist_items w
    WHERE w.owner_id = ${user.id} ORDER BY w.sort_order, w.created_at`;
  return rows.map(({ image_keys, ...item }) => ({ ...item, images: imagePaths(image_keys) }));
}

/**
 * Runs `body` with the pictures read first. `upload()` stores them; if the
 * transaction then fails, the new objects are removed again so nothing is orphaned.
 */
async function withUploadedImages<T>(images: unknown[] | undefined, body: (count: number, upload: () => Promise<StoredImage[]>) => Promise<T>): Promise<T> {
  const pictures = await readImageUploads(images ?? []);
  const stored: StoredImage[] = [];
  try {
    // Uploaded inside the transaction, after its checks, so a refused change never stores anything.
    return await body(pictures.length, async () => {
      for (const p of pictures) stored.push(await storeImage(p));
      return stored;
    });
  } catch (err) {
    await discardImages(stored.map((s) => s.key));
    throw err;
  }
}

async function insertImages(tx: postgres.TransactionSql, itemId: string, images: { key: string; type: string }[]): Promise<void> {
  if (images.length === 0) return;
  await tx`
    INSERT INTO wishlist_images ${tx(
      images.map((im, position) => ({ key: im.key, item_id: itemId, type: im.type, position })),
      "key",
      "item_id",
      "type",
      "position",
    )}`;
}

export async function addItem(user: SessionUser, input: ItemInput): Promise<void> {
  assertMember(user);
  const item = parseItem(input);
  await withUploadedImages(input.images, (_count, upload) =>
    db().begin(async (tx) => {
      await assertEditable(tx);
      // Lock the owner's row so concurrent adds can't both pass the limit check.
      await tx`SELECT 1 FROM users WHERE id = ${user.id} FOR UPDATE`;
      const [{ n, next }] = await tx<{ n: number; next: number }[]>`
        SELECT count(*)::int AS n, coalesce(max(sort_order) + 1, 0)::int AS next
        FROM wishlist_items WHERE owner_id = ${user.id}`;
      if (n >= MAX_ITEMS) throw new UserError(`You can have up to ${MAX_ITEMS} wishes.`);
      const [{ id }] = await tx<{ id: string }[]>`
        INSERT INTO wishlist_items (owner_id, text, priority, links, note, sort_order)
        VALUES (${user.id}, ${item.text}, ${item.priority}, ${item.links}::text[], ${item.note}, ${next})
        RETURNING id`;
      await insertImages(tx, id, await upload());
    }),
  );
}

export async function updateItem(user: SessionUser, itemId: unknown, input: ItemInput): Promise<void> {
  assertMember(user);
  const id = parseId(itemId);
  const item = parseItem(input);
  // Names that don't belong to this wish are simply ignored.
  const removeKeys = new Set((input.removeImages ?? []).map((n) => (typeof n === "string" ? keyFromImageName(n) : null)));
  const removed = await withUploadedImages(input.images, (count, upload) =>
    db().begin(async (tx) => {
      await assertEditable(tx);
      const [found] = await tx`SELECT 1 FROM wishlist_items WHERE id = ${id} AND owner_id = ${user.id} FOR UPDATE`;
      if (!found) throw new UserError(NOT_FOUND);
      await tx`
        UPDATE wishlist_items
        SET text = ${item.text}, priority = ${item.priority}, links = ${item.links}::text[], note = ${item.note}
        WHERE id = ${id}`;

      const current = await tx<{ key: string; type: string }[]>`
        SELECT key, type FROM wishlist_images WHERE item_id = ${id} ORDER BY position`;
      const kept = current.filter((im) => !removeKeys.has(im.key));
      const dropped = current.filter((im) => removeKeys.has(im.key));
      if (kept.length + count > MAX_IMAGES) throw new UserError(`A wish can have up to ${MAX_IMAGES} pictures. Remove one first.`);
      if (dropped.length === 0 && count === 0) return [];

      // Rewrite the list densely: the kept pictures in their order, then the new ones.
      const added = await upload();
      await tx`DELETE FROM wishlist_images WHERE item_id = ${id}`;
      await insertImages(tx, id, [...kept, ...added]);
      return dropped.map((im) => im.key);
    }),
  );
  await discardImages(removed);
}

export async function deleteItem(user: SessionUser, itemId: unknown): Promise<void> {
  assertMember(user);
  const id = parseId(itemId);
  const imageKeys = await db().begin(async (tx) => {
    await assertEditable(tx);
    const images = await tx<{ key: string }[]>`
      SELECT i.key FROM wishlist_images i JOIN wishlist_items w ON w.id = i.item_id
      WHERE w.id = ${id} AND w.owner_id = ${user.id}`;
    // Its picture rows go with it (ON DELETE CASCADE); the objects are removed after commit.
    const deleted = await tx`DELETE FROM wishlist_items WHERE id = ${id} AND owner_id = ${user.id}`;
    if (deleted.count === 0) throw new UserError(NOT_FOUND);
    return images.map((r) => r.key);
  });
  await discardImages(imageKeys);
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
      links: string[] | null;
      note: string | null;
      image_keys: string[] | null;
      hidden: boolean | null;
    }[]
  >`
    SELECT u.id AS user_id, u.username, u.display_name, u.is_remote,
           w.id, w.text, w.priority, w.links, w.note, ${imageKeysOf(db(), db()`w.id`)} AS image_keys,
           (w.hidden_by_admin_at IS NOT NULL) AS hidden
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
      entry.items.push({
        id: r.id,
        text: r.text!,
        priority: r.priority!,
        links: r.links!,
        note: r.note,
        images: imagePaths(r.image_keys!),
        hidden: r.hidden!,
      });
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

/**
 * The picture behind /wish-image/<name>, if the viewer may see it: the same
 * rule as the board (active owner; hidden items only for their owner and admins).
 */
export async function findVisibleImage(viewer: SessionUser, name: string): Promise<{ key: string; type: string } | null> {
  assertMember(viewer);
  const key = keyFromImageName(name);
  if (!key) return null;
  const isAdmin = viewer.role === "admin";
  const [row] = await db()<{ type: string }[]>`
    SELECT i.type
    FROM wishlist_images i
    JOIN wishlist_items w ON w.id = i.item_id
    JOIN users u ON u.id = w.owner_id
    WHERE i.key = ${key} AND u.status = 'active'
      AND (w.hidden_by_admin_at IS NULL OR ${isAdmin} OR w.owner_id = ${viewer.id})`;
  return row ? { key, type: row.type } : null;
}
