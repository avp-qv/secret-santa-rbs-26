import "server-only";
import { z } from "zod";
import type { SessionUser } from "./auth/sessions";
import { writeAudit } from "./audit";
import { db } from "./db";
import { DRAWN_STATES, peekEvent } from "./draw/state";
import { logUnexpected, UserError } from "./errors";
import { assertMember } from "./guards";
import { hitRateLimit, RATE_LIMITS } from "./rate-limit";
import { multiLine } from "./text";
import { MAX_THANKS_IMAGES } from "../wish-image";
import { discardImages, readImageUploads, storeImage } from "./wish-images";

// The "Thanks, Santa" wall. Notes are signed by the person saying thanks and
// addressed to "Santa", so everyone sees who thanked their Santa, but the Santa
// themselves is never named.

export const THANKS_MAX = 500;

export type ThanksNote = {
  id: string;
  body: string;
  /** The optional pictures of the gift, as app addresses. */
  images: string[];
  createdAt: Date;
  mine: boolean;
  author: { username: string; displayName: string };
};

const KEY_RE = /^thanks\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(webp|jpg)$/;
const thanksImagePath = (key: string | null) => {
  const m = key ? KEY_RE.exec(key) : null;
  return m ? `/thanks-image/${m[1]}.${m[2]}` : null;
};

/** The stored picture behind a /thanks-image/<name> address, or null. */
export async function findThanksImage(user: SessionUser, name: string): Promise<{ key: string; type: string } | null> {
  assertMember(user);
  const key = `thanks/${name}`;
  if (!KEY_RE.test(key)) return null;
  const [row] = await db()<{ key: string; type: string }[]>`SELECT key, type FROM thanks_images WHERE key = ${key}`;
  return row ?? null;
}

const bodySchema = z
  .string({ error: "Please write a few words." })
  .transform(multiLine)
  .pipe(z.string().min(1, "Please write a few words.").max(THANKS_MAX, `Keep it under ${THANKS_MAX} characters.`));

/** The wall opens once names are drawn and stays open after the Big Reveal. */
export async function thanksOpen(): Promise<boolean> {
  const { state } = await peekEvent();
  return state === "revealed" || DRAWN_STATES.includes(state);
}

export async function listThanks(user: SessionUser): Promise<ThanksNote[]> {
  assertMember(user);
  const rows = await db()<{ id: string; body: string; imageKeys: string[]; createdAt: Date; authorId: string; username: string; displayName: string }[]>`
    SELECT t.id, t.body,
           coalesce((SELECT array_agg(i.key ORDER BY i.position) FROM thanks_images i WHERE i.note_id = t.id), '{}') AS "imageKeys",
           t.created_at AS "createdAt", t.author_id AS "authorId", u.username, u.display_name AS "displayName"
    FROM thanks_notes t JOIN users u ON u.id = t.author_id
    ORDER BY t.created_at DESC, t.id DESC LIMIT 200`;
  return rows.map((r) => ({ id: r.id, body: r.body, images: r.imageKeys.map(thanksImagePath).filter((x): x is string => x !== null), createdAt: r.createdAt, mine: r.authorId === user.id, author: { username: r.username, displayName: r.displayName } }));
}

/** `rawImages` are the optional pictures (already shrunk by the browser), up to two. */
export async function postThanks(user: SessionUser, rawBody: unknown, rawImages: unknown[] = []): Promise<void> {
  assertMember(user);
  const body = bodySchema.safeParse(rawBody);
  if (!body.success) throw new UserError(body.error.issues[0]?.message ?? "Invalid note.");
  if (!(await thanksOpen())) throw new UserError("The wall opens once names are drawn.");
  const chosen = rawImages.filter((v) => v instanceof Blob && v.size > 0);
  if (chosen.length > MAX_THANKS_IMAGES) throw new UserError(`Add up to ${MAX_THANKS_IMAGES} pictures per note.`);
  const uploads = await readImageUploads(chosen);
  const r = await hitRateLimit(RATE_LIMITS.thanksPerDay, user.id);
  if (!r.allowed) throw new UserError("That's a lot of love for one day! Try again tomorrow.");
  const stored: Awaited<ReturnType<typeof storeImage>>[] = [];
  try {
    for (const upload of uploads) stored.push(await storeImage(upload, "thanks"));
  } catch (err) {
    await discardImages(stored.map((s) => s.key));
    logUnexpected("thanks.image", err);
    throw new UserError("We couldn't save your pictures right now. Try again, or post your note without them.");
  }
  try {
    await db().begin(async (tx) => {
      const [note] = await tx<{ id: string }[]>`INSERT INTO thanks_notes (author_id, body) VALUES (${user.id}, ${body.data}) RETURNING id`;
      if (stored.length > 0) {
        await tx`INSERT INTO thanks_images ${tx(stored.map((im, position) => ({ key: im.key, note_id: note.id, type: im.type, position })))}`;
      }
    });
  } catch (err) {
    await discardImages(stored.map((s) => s.key));
    throw err;
  }
}

/**
 * Authors edit their own note: new text, and pictures to keep (by their
 * /thanks-image/<name>) plus new uploads, up to two in all. Pictures not kept are removed.
 */
export async function updateThanks(user: SessionUser, rawId: unknown, rawBody: unknown, rawKeep: unknown[] = [], rawImages: unknown[] = []): Promise<void> {
  assertMember(user);
  const id = z.uuid().safeParse(rawId);
  if (!id.success) throw new UserError("That note is already gone.");
  const body = bodySchema.safeParse(rawBody);
  if (!body.success) throw new UserError(body.error.issues[0]?.message ?? "Invalid note.");
  const keepKeys = [...new Set(rawKeep.filter((v): v is string => typeof v === "string").map((n) => `thanks/${n}`))].filter((k) => KEY_RE.test(k));
  const chosen = rawImages.filter((v) => v instanceof Blob && v.size > 0);
  if (keepKeys.length + chosen.length > MAX_THANKS_IMAGES) throw new UserError(`Add up to ${MAX_THANKS_IMAGES} pictures per note.`);
  const uploads = await readImageUploads(chosen);

  const stored: Awaited<ReturnType<typeof storeImage>>[] = [];
  try {
    for (const upload of uploads) stored.push(await storeImage(upload, "thanks"));
  } catch (err) {
    await discardImages(stored.map((s) => s.key));
    logUnexpected("thanks.image", err);
    throw new UserError("We couldn't save your pictures right now. Try again, or save your note without them.");
  }

  let removed: string[];
  try {
    removed = await db().begin(async (tx) => {
      const [note] = await tx`SELECT 1 FROM thanks_notes WHERE id = ${id.data} AND author_id = ${user.id} FOR UPDATE`;
      if (!note) throw new UserError("That note is already gone.");
      const current = await tx<{ key: string; type: string }[]>`SELECT key, type FROM thanks_images WHERE note_id = ${id.data} ORDER BY position`;
      const kept = keepKeys.map((k) => current.find((c) => c.key === k)).filter((c): c is { key: string; type: string } => !!c);
      const finalImages = [...kept, ...stored];
      await tx`UPDATE thanks_notes SET body = ${body.data} WHERE id = ${id.data}`;
      await tx`DELETE FROM thanks_images WHERE note_id = ${id.data}`;
      if (finalImages.length > 0) {
        await tx`INSERT INTO thanks_images ${tx(finalImages.map((im, position) => ({ key: im.key, note_id: id.data, type: im.type, position })))}`;
      }
      return current.filter((c) => !kept.some((k) => k.key === c.key)).map((c) => c.key);
    });
  } catch (err) {
    await discardImages(stored.map((s) => s.key));
    throw err;
  }
  await discardImages(removed);
}

/** Authors delete their own notes; admins delete any (audited, without the text). */
export async function deleteThanks(user: SessionUser, rawId: unknown): Promise<void> {
  assertMember(user);
  const id = z.uuid().safeParse(rawId);
  if (!id.success) throw new UserError("That note is already gone.");
  const imageKeys = await db().begin(async (tx) => {
    const images = await tx<{ key: string }[]>`SELECT key FROM thanks_images WHERE note_id = ${id.data}`;
    const [row] = await tx<{ author_id: string }[]>`
      DELETE FROM thanks_notes WHERE id = ${id.data} AND (author_id = ${user.id} OR ${user.role === "admin"})
      RETURNING author_id`;
    if (!row) throw new UserError("That note is already gone.");
    if (row.author_id !== user.id) await writeAudit(tx, { actor: user, action: "thanks.deleted" });
    return images.map((i) => i.key);
  });
  await discardImages(imageKeys);
}
