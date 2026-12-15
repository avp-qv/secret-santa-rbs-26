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
import { discardImages, readImageUpload, storeImage } from "./wish-images";

// The "Thanks, Santa" wall. Notes are signed by the person saying thanks and
// addressed to "Santa", so everyone sees who thanked their Santa, but the Santa
// themselves is never named.

export const THANKS_MAX = 500;

export type ThanksNote = {
  id: string;
  body: string;
  /** The optional picture of the gift, as an app address. */
  image: string | null;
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
  const [row] = await db()<{ key: string; type: string }[]>`SELECT image_key AS key, image_type AS type FROM thanks_notes WHERE image_key = ${key}`;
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
  const rows = await db()<{ id: string; body: string; imageKey: string | null; createdAt: Date; authorId: string; username: string; displayName: string }[]>`
    SELECT t.id, t.body, t.image_key AS "imageKey", t.created_at AS "createdAt", t.author_id AS "authorId", u.username, u.display_name AS "displayName"
    FROM thanks_notes t JOIN users u ON u.id = t.author_id
    ORDER BY t.created_at DESC, t.id DESC LIMIT 200`;
  return rows.map((r) => ({ id: r.id, body: r.body, image: thanksImagePath(r.imageKey), createdAt: r.createdAt, mine: r.authorId === user.id, author: { username: r.username, displayName: r.displayName } }));
}

/** `rawImage` is the optional picture (already shrunk by the browser). */
export async function postThanks(user: SessionUser, rawBody: unknown, rawImage: unknown = null): Promise<void> {
  assertMember(user);
  const body = bodySchema.safeParse(rawBody);
  if (!body.success) throw new UserError(body.error.issues[0]?.message ?? "Invalid note.");
  if (!(await thanksOpen())) throw new UserError("The wall opens once names are drawn.");
  const upload = await readImageUpload(rawImage);
  const r = await hitRateLimit(RATE_LIMITS.thanksPerDay, user.id);
  if (!r.allowed) throw new UserError("That's a lot of love for one day! Try again tomorrow.");
  let stored: Awaited<ReturnType<typeof storeImage>> | null = null;
  if (upload) {
    try {
      stored = await storeImage(upload, "thanks");
    } catch (err) {
      logUnexpected("thanks.image", err);
      throw new UserError("We couldn't save your picture right now. Try again, or post your note without it.");
    }
  }
  try {
    await db()`
      INSERT INTO thanks_notes (author_id, body, image_key, image_type)
      VALUES (${user.id}, ${body.data}, ${stored?.key ?? null}, ${stored?.type ?? null})`;
  } catch (err) {
    await discardImages([stored?.key]);
    throw err;
  }
}

/** Authors delete their own notes; admins delete any (audited, without the text). */
export async function deleteThanks(user: SessionUser, rawId: unknown): Promise<void> {
  assertMember(user);
  const id = z.uuid().safeParse(rawId);
  if (!id.success) throw new UserError("That note is already gone.");
  const imageKey = await db().begin(async (tx) => {
    const [row] = await tx<{ author_id: string; image_key: string | null }[]>`
      DELETE FROM thanks_notes WHERE id = ${id.data} AND (author_id = ${user.id} OR ${user.role === "admin"})
      RETURNING author_id, image_key`;
    if (!row) throw new UserError("That note is already gone.");
    if (row.author_id !== user.id) await writeAudit(tx, { actor: user, action: "thanks.deleted" });
    return row.image_key;
  });
  await discardImages([imageKey]);
}
