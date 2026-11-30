import "server-only";
import type postgres from "postgres";
import { z } from "zod";
import { writeAudit } from "../audit";
import type { SessionUser } from "../auth/sessions";
import { assignmentAad, assignmentTag, open } from "../crypto";
import { db } from "../db";
import { discardDraw, RESET_CONFIRMATION } from "../draw/admin";
import { UserError } from "../errors";
import type { EventState } from "../event";
import { assertAdmin } from "../guards";
import { hitRateLimit, RATE_LIMITS } from "../rate-limit";
import { singleLine } from "../text";

// Break-glass (emergency) access.
//
// An admin asks to see ONE fact: one person's Santa, or one person's Child
// (or asks to reset a locked draw). They give a reason and type a fixed
// confirmation phrase. If there is another active admin, that admin must
// approve. Once approved, the requester alone can view the answer for 10
// minutes. The answer is decrypted on demand, returned only in that response,
// and never stored or logged. Every step is in the append-only audit log, and
// the other admins are notified of each request and each use.

export const CONFIRMATION_PHRASE = "I understand this reveals hidden information";
export const VIEW_MINUTES = 10;
export const APPROVAL_MINUTES = 60;

export type Scope = "santa" | "child" | "reset";
export type Status = "pending" | "approved" | "rejected" | "consumed" | "expired";

export type BreakGlassRequest = {
  id: string;
  requester: string;
  target: string | null;
  scope: Scope;
  reason: string;
  status: Status;
  createdAt: Date;
  approver: string | null;
  expiresAt: Date | null;
  mine: boolean;
  canApprove: boolean;
  canUse: boolean;
};

export type Revealed = { targetName: string; scope: "santa" | "child"; answerName: string; expiresAt: Date };

type Row = {
  id: string;
  requester_id: string;
  requester: string;
  target_user_id: string | null;
  target: string | null;
  scope: Scope;
  reason: string;
  status: Status;
  created_at: Date;
  approver: string | null;
  expires_at: Date | null;
  now: Date;
};

/** Pending requests lapse after an hour; approved ones after the 10-minute window. */
function effectiveStatus(r: Pick<Row, "status" | "created_at" | "expires_at" | "now">): Status {
  if (r.status === "pending" && r.created_at.getTime() + APPROVAL_MINUTES * 60_000 <= r.now.getTime()) return "expired";
  if (r.status === "approved" && r.expires_at && r.expires_at <= r.now) return "expired";
  return r.status;
}

async function otherActiveAdmins(tx: postgres.TransactionSql, admin: SessionUser): Promise<string[]> {
  const rows = await tx<{ id: string }[]>`
    SELECT id FROM users WHERE role = 'admin' AND status = 'active' AND id <> ${admin.id}`;
  return rows.map((r) => r.id);
}

async function notifyOtherAdmins(tx: postgres.TransactionSql, admin: SessionUser): Promise<void> {
  for (const id of await otherActiveAdmins(tx, admin)) {
    await tx`INSERT INTO user_notices (user_id, kind) VALUES (${id}, 'break_glass')`;
  }
}

async function liveGenerationId(tx: postgres.TransactionSql): Promise<string | null> {
  const [g] = await tx<{ id: string }[]>`SELECT id FROM generations WHERE status = 'active'`;
  return g?.id ?? null;
}

const requestSchema = z.object({
  scope: z.enum(["santa", "child", "reset"], { error: "Choose what you need to see." }),
  targetId: z.uuid().nullable(),
  reason: z
    .string({ error: "Please give a reason." })
    .transform(singleLine)
    .pipe(z.string().min(10, "Please give a reason of at least 10 characters.").max(500, "Keep the reason under 500 characters.")),
});

export async function requestAccess(
  admin: SessionUser,
  input: { scope: unknown; targetId: unknown; reason: unknown; confirmation: unknown },
): Promise<{ needsApproval: boolean }> {
  assertAdmin(admin);
  if (typeof input.confirmation !== "string" || input.confirmation.trim() !== CONFIRMATION_PHRASE) {
    throw new UserError(`Type the confirmation exactly: “${CONFIRMATION_PHRASE}”.`);
  }
  const parsed = requestSchema.safeParse({
    scope: input.scope,
    targetId: input.scope === "reset" ? null : input.targetId,
    reason: input.reason,
  });
  if (!parsed.success) throw new UserError(parsed.error.issues[0]?.message ?? "Invalid request.");
  const { scope, targetId, reason } = parsed.data;
  if (scope !== "reset" && !targetId) throw new UserError("Choose the person this is about.");
  if (targetId === admin.id) throw new UserError("You can't look up your own pairing.");

  const limit = await hitRateLimit(RATE_LIMITS.breakGlassPerDay, admin.id);
  if (!limit.allowed) throw new UserError("Too many emergency requests today.");

  return db().begin(async (tx) => {
    const [s] = await tx<{ state: EventState }[]>`SELECT state FROM event_settings FOR SHARE`;
    const generationId = await liveGenerationId(tx);
    let target: { id: string; username: string } | undefined;
    if (scope === "reset") {
      if (s.state !== "locked") throw new UserError("Emergency reset is only for a locked draw. Before Lock, use Reset on the Draw page.");
    } else {
      if (!generationId) throw new UserError("Names haven't been drawn, so there's nothing to look up.");
      [target] = await tx<{ id: string; username: string }[]>`SELECT id, username FROM users WHERE id = ${targetId}`;
      const tag = target ? assignmentTag("santa", generationId, target.id) : null;
      const inDraw = tag && (await tx`SELECT 1 FROM assignments WHERE generation_id = ${generationId} AND santa_tag = ${tag}`).length > 0;
      if (!target || !inDraw) throw new UserError("That person isn't in the current draw.");
    }

    const needsApproval = (await otherActiveAdmins(tx, admin)).length > 0;
    await tx`
      INSERT INTO break_glass_requests (requester_id, target_user_id, scope, reason, status, decided_at, expires_at)
      VALUES (${admin.id}, ${target?.id ?? null}, ${scope}, ${reason}, ${needsApproval ? "pending" : "approved"},
              ${needsApproval ? null : tx`now()`}, ${needsApproval ? null : tx`now() + make_interval(mins => ${VIEW_MINUTES})`})`;
    await writeAudit(tx, {
      actor: admin,
      action: "break_glass.requested",
      target,
      reason,
      metadata: { scope, needsApproval },
    });
    await notifyOtherAdmins(tx, admin);
    return { needsApproval };
  });
}

async function loadRequest(tx: postgres.TransactionSql, requestId: unknown): Promise<Row> {
  const id = z.uuid().safeParse(requestId);
  if (!id.success) throw new UserError("That request no longer exists.");
  const [r] = await tx<Row[]>`
    SELECT b.id, b.requester_id, ru.username AS requester, b.target_user_id, tu.username AS target, b.scope, b.reason,
           b.status, b.created_at, au.username AS approver, b.expires_at, now() AS now
    FROM break_glass_requests b
    JOIN users ru ON ru.id = b.requester_id
    LEFT JOIN users tu ON tu.id = b.target_user_id
    LEFT JOIN users au ON au.id = b.approver_id
    WHERE b.id = ${id.data}
    FOR UPDATE OF b`;
  if (!r) throw new UserError("That request no longer exists.");
  return r;
}

/** The other admin approves (opening the 10-minute window) or rejects. */
export async function decideRequest(admin: SessionUser, requestId: unknown, approve: boolean): Promise<void> {
  assertAdmin(admin);
  await db().begin(async (tx) => {
    const r = await loadRequest(tx, requestId);
    if (r.requester_id === admin.id) throw new UserError("Another admin has to decide on your request.");
    const status = effectiveStatus(r);
    if (status !== "pending") throw new UserError(status === "expired" ? "That request has expired." : "That request has already been decided.");
    await tx`
      UPDATE break_glass_requests
      SET status = ${approve ? "approved" : "rejected"}, approver_id = ${admin.id}, decided_at = now(),
          expires_at = ${approve ? tx`now() + make_interval(mins => ${VIEW_MINUTES})` : null}
      WHERE id = ${r.id}`;
    await writeAudit(tx, {
      actor: admin,
      action: approve ? "break_glass.approved" : "break_glass.rejected",
      target: r.target_user_id && r.target ? { id: r.target_user_id, username: r.target } : undefined,
      metadata: { scope: r.scope, requester: r.requester },
    });
  });
}

async function assertUsable(r: Row, admin: SessionUser, scope: "pairing" | "reset") {
  if (r.requester_id !== admin.id) throw new UserError("Only the admin who asked can use this.");
  if ((scope === "reset") !== (r.scope === "reset")) throw new UserError("This request is for something else.");
  const status = effectiveStatus(r);
  if (status === "pending") throw new UserError("Waiting for another admin to approve.");
  if (status !== "approved") throw new UserError(status === "expired" ? "This access has expired." : "This request can't be used.");
}

/**
 * Reveals the single answer for an approved pairing request. Decrypted on
 * demand, returned only to the requester, never stored; each view is audited
 * and the other admins are notified.
 */
export async function viewAccess(admin: SessionUser, requestId: unknown): Promise<Revealed> {
  assertAdmin(admin);
  return db().begin(async (tx) => {
    const r = await loadRequest(tx, requestId);
    await assertUsable(r, admin, "pairing");
    const generationId = await liveGenerationId(tx);
    if (!generationId) throw new UserError("There is no live draw any more.");
    const targetId = r.target_user_id!;
    const scope = r.scope as "santa" | "child";
    // Their Child: the row where they are the Santa. Their Santa: the row where they are the Child.
    const tag = assignmentTag(scope === "child" ? "santa" : "child", generationId, targetId);
    const [row] = await tx<{ id: string; santa_ct: Buffer; child_ct: Buffer; key_version: number; version: number }[]>`
      SELECT id, santa_ct, child_ct, key_version, version FROM assignments
      WHERE generation_id = ${generationId} AND ${scope === "child" ? tx`santa_tag` : tx`child_tag`} = ${tag}`;
    if (!row) throw new UserError("That person is no longer in the draw.");
    const answerId =
      scope === "child"
        ? open(row.child_ct, assignmentAad(row.id, "child", row.version), row.key_version)
        : open(row.santa_ct, assignmentAad(row.id, "santa", row.version), row.key_version);
    const [names] = await tx<{ target: string; answer: string }[]>`
      SELECT (SELECT display_name FROM users WHERE id = ${targetId}) AS target,
             (SELECT display_name FROM users WHERE id = ${answerId}) AS answer`;

    await tx`UPDATE break_glass_requests SET viewed_at = coalesce(viewed_at, now()) WHERE id = ${r.id}`;
    await writeAudit(tx, {
      actor: admin,
      action: "break_glass.viewed",
      target: { id: targetId, username: r.target! },
      reason: r.reason,
      metadata: { scope },
    });
    await notifyOtherAdmins(tx, admin);
    return { targetName: names.target, scope, answerName: names.answer, expiresAt: r.expires_at! };
  });
}

/** Resets a locked draw, with an approved reset request and the typed RESET confirmation. */
export async function emergencyReset(admin: SessionUser, requestId: unknown, confirmation: unknown): Promise<void> {
  assertAdmin(admin);
  if (confirmation !== RESET_CONFIRMATION) throw new UserError(`Type ${RESET_CONFIRMATION} to confirm.`);
  await db().begin(async (tx) => {
    const r = await loadRequest(tx, requestId);
    await assertUsable(r, admin, "reset");
    const [s] = await tx<{ state: EventState }[]>`SELECT state FROM event_settings FOR UPDATE`;
    if (s.state !== "locked") throw new UserError("The draw isn't locked any more.");
    const spun = await discardDraw(tx, admin, "locked");
    await tx`UPDATE break_glass_requests SET status = 'consumed', viewed_at = now() WHERE id = ${r.id}`;
    await writeAudit(tx, { actor: admin, action: "break_glass.reset", reason: r.reason, metadata: { alreadySpun: spun } });
    await notifyOtherAdmins(tx, admin);
  });
}

/** Requests for the Emergency Access page. Never includes any answer. */
export async function listRequests(admin: SessionUser): Promise<BreakGlassRequest[]> {
  assertAdmin(admin);
  const rows = await db()<Row[]>`
    SELECT b.id, b.requester_id, ru.username AS requester, b.target_user_id, tu.display_name AS target, b.scope, b.reason,
           b.status, b.created_at, au.username AS approver, b.expires_at, now() AS now
    FROM break_glass_requests b
    JOIN users ru ON ru.id = b.requester_id
    LEFT JOIN users tu ON tu.id = b.target_user_id
    LEFT JOIN users au ON au.id = b.approver_id
    ORDER BY b.created_at DESC
    LIMIT 50`;
  return rows.map((r) => {
    const status = effectiveStatus(r);
    const mine = r.requester_id === admin.id;
    return {
      id: r.id,
      requester: r.requester,
      target: r.target,
      scope: r.scope,
      reason: r.reason,
      status,
      createdAt: r.created_at,
      approver: r.approver,
      expiresAt: r.expires_at,
      mine,
      canApprove: !mine && status === "pending",
      canUse: mine && status === "approved",
    };
  });
}

/** Unseen "emergency access was requested/used" notices for this admin. */
export async function getAdminNotices(admin: SessionUser): Promise<{ id: string; createdAt: Date }[]> {
  assertAdmin(admin);
  return db()<{ id: string; createdAt: Date }[]>`
    SELECT id, created_at AS "createdAt" FROM user_notices
    WHERE user_id = ${admin.id} AND kind = 'break_glass' AND seen_at IS NULL ORDER BY created_at`;
}

export async function dismissAdminNotices(admin: SessionUser): Promise<void> {
  assertAdmin(admin);
  await db()`UPDATE user_notices SET seen_at = now() WHERE user_id = ${admin.id} AND kind = 'break_glass' AND seen_at IS NULL`;
}
