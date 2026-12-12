import "server-only";
import { z } from "zod";
import type { SessionUser } from "./auth/sessions";
import { writeAudit } from "./audit";
import { db } from "./db";
import { UserError } from "./errors";
import { assertAdmin, assertMember } from "./guards";
import { hitRateLimit, RATE_LIMITS } from "./rate-limit";
import { multiLine } from "./text";

// Feedback for the admins: how the event went, ideas for next year, anything
// else. Only admins read it. An anonymous submission stores no author at all.

export const FEEDBACK_MAX = 2000;

export type FeedbackEntry = {
  id: string;
  rating: number | null;
  body: string;
  createdAt: Date;
  author: { username: string; displayName: string } | null;
};

const ratingSchema = z.union([z.literal(""), z.coerce.number().int().min(1).max(5)]).transform((v) => (v === "" ? null : v));
const bodySchema = z.string().transform(multiLine).pipe(z.string().max(FEEDBACK_MAX, `Keep it under ${FEEDBACK_MAX} characters.`));

export async function submitFeedback(user: SessionUser, raw: { rating: unknown; body: unknown; anonymous: unknown }): Promise<void> {
  assertMember(user);
  const rating = ratingSchema.safeParse(typeof raw.rating === "string" ? raw.rating : "");
  if (!rating.success) throw new UserError("Please pick a rating from 1 to 5.");
  const body = bodySchema.safeParse(typeof raw.body === "string" ? raw.body : "");
  if (!body.success) throw new UserError(body.error.issues[0]?.message ?? "Invalid feedback.");
  if (rating.data === null && body.data === "") throw new UserError("Pick a rating or write a few words.");

  const r = await hitRateLimit(RATE_LIMITS.feedbackPerDay, user.id);
  if (!r.allowed) throw new UserError("You've sent a lot of feedback today. Thank you! Please try again tomorrow.");
  await db()`
    INSERT INTO feedback (author_id, rating, body)
    VALUES (${raw.anonymous === "on" ? null : user.id}, ${rating.data}, ${body.data})`;
}

export async function listFeedback(admin: SessionUser): Promise<FeedbackEntry[]> {
  assertAdmin(admin);
  const rows = await db()<{ id: string; rating: number | null; body: string; createdAt: Date; username: string | null; displayName: string | null }[]>`
    SELECT f.id, f.rating, f.body, f.created_at AS "createdAt", u.username, u.display_name AS "displayName"
    FROM feedback f LEFT JOIN users u ON u.id = f.author_id
    ORDER BY f.created_at DESC, f.id DESC`;
  return rows.map(({ username, displayName, ...f }) => ({ ...f, author: username && displayName ? { username, displayName } : null }));
}

export async function deleteFeedback(admin: SessionUser, rawId: unknown): Promise<void> {
  assertAdmin(admin);
  const id = z.uuid().safeParse(rawId);
  if (!id.success) throw new UserError("That feedback is already gone.");
  await db().begin(async (tx) => {
    const deleted = await tx`DELETE FROM feedback WHERE id = ${id.data} RETURNING id`;
    if (deleted.length === 0) throw new UserError("That feedback is already gone.");
    await writeAudit(tx, { actor: admin, action: "feedback.deleted" });
  });
}
