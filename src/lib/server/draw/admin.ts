import "server-only";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { writeAudit } from "../audit";
import type { SessionUser } from "../auth/sessions";
import { assignmentAad, assignmentTag, currentKeyVersion, seal } from "../crypto";
import { db } from "../db";
import { UserError } from "../errors";
import type { EventState } from "../event";
import { assertAdmin } from "../guards";
import { drawCycle, validateCycle, type Exclusion } from "./cycle";

export const MIN_PARTICIPANTS = 3;
export const RESET_CONFIRMATION = "RESET";
export const REVEAL_CONFIRMATION = "REVEAL";

/** Everything the admin dashboard may know about the draw: states and counts, never pairs. */
export type DrawStatus = {
  state: EventState;
  activeCount: number;
  pendingCount: number;
  generation: { participantCount: number; spunCount: number; createdAt: Date; lockedAt: Date | null } | null;
};

export async function getDrawStatus(admin: SessionUser): Promise<DrawStatus> {
  assertAdmin(admin);
  const [row] = await db()<
    {
      state: EventState;
      active_count: number;
      pending_count: number;
      participant_count: number | null;
      spun_count: number | null;
      created_at: Date | null;
      locked_at: Date | null;
    }[]
  >`
    SELECT s.state,
           (SELECT count(*)::int FROM users WHERE status = 'active') AS active_count,
           (SELECT count(*)::int FROM users WHERE status = 'pending') AS pending_count,
           g.participant_count, g.created_at, g.locked_at,
           (SELECT count(*)::int FROM assignments a WHERE a.generation_id = g.id AND a.spun_at IS NOT NULL) AS spun_count
    FROM event_settings s LEFT JOIN generations g ON g.status = 'active'`;
  return {
    state: row.state,
    activeCount: row.active_count,
    pendingCount: row.pending_count,
    generation:
      row.participant_count === null
        ? null
        : { participantCount: row.participant_count, spunCount: row.spun_count ?? 0, createdAt: row.created_at!, lockedAt: row.locked_at },
  };
}

async function transition(tx: postgres.TransactionSql, admin: SessionUser, from: EventState, to: EventState): Promise<void> {
  const updated = await tx`UPDATE event_settings SET state = ${to}, updated_by = ${admin.id} WHERE state = ${from}`;
  if (updated.count === 0) throw new UserError("The event has moved on since you loaded this page. Please refresh.");
}

export async function setRegistrationOpen(admin: SessionUser, open: boolean): Promise<void> {
  assertAdmin(admin);
  await db().begin(async (tx) => {
    if (open) await transition(tx, admin, "registration_closed", "registration_open");
    else await transition(tx, admin, "registration_open", "registration_closed");
    await writeAudit(tx, { actor: admin, action: open ? "registration.reopened" : "registration.closed" });
  });
}

/**
 * Draws names: one random cycle over every active member, validated,
 * encrypted and stored in a single transaction together with the state change.
 * If anything fails, nothing is saved. The plaintext pairs exist only in this
 * function's memory and are never returned or logged.
 */
export async function generateAssignments(admin: SessionUser): Promise<{ participants: number }> {
  assertAdmin(admin);
  return db().begin(async (tx) => {
    const [settings] = await tx<{ state: EventState; exclusions_enabled: boolean }[]>`
      SELECT state, exclusions_enabled FROM event_settings FOR UPDATE`;
    if (settings.state !== "registration_closed") {
      throw new UserError(
        settings.state === "registration_open" ? "Close registration before drawing names." : "Names have already been drawn.",
      );
    }

    const ids = (await tx<{ id: string }[]>`SELECT id FROM users WHERE status = 'active' ORDER BY id FOR SHARE`).map((r) => r.id);
    if (ids.length < MIN_PARTICIPANTS) throw new UserError(`At least ${MIN_PARTICIPANTS} people must be in the draw.`);

    const exclusions: Exclusion[] = settings.exclusions_enabled
      ? (
          await tx<{ a_id: string; b_id: string }[]>`
            SELECT a_id, b_id FROM exclusions WHERE a_id = ANY(${ids}::uuid[]) AND b_id = ANY(${ids}::uuid[])`
        ).map((r) => [r.a_id, r.b_id] as const)
      : [];

    let pairs;
    try {
      pairs = drawCycle(ids, exclusions);
    } catch {
      throw new UserError("Couldn't find a draw that respects all the exclusions. Remove some and try again.");
    }
    // Belt and braces: never store a draw that fails validation.
    if (validateCycle(ids, pairs, exclusions) !== null) throw new Error("draw failed validation");

    const generationId = randomUUID();
    await tx`
      INSERT INTO generations (id, participant_count, created_by)
      VALUES (${generationId}, ${ids.length}, ${admin.id})`;

    const keyVersion = currentKeyVersion();
    const rows = pairs.map(({ santa, child }) => {
      const id = randomUUID();
      return {
        id,
        generation_id: generationId,
        santa_tag: assignmentTag("santa", generationId, santa),
        child_tag: assignmentTag("child", generationId, child),
        santa_ct: seal(santa, assignmentAad(id, "santa", 1)),
        child_ct: seal(child, assignmentAad(id, "child", 1)),
        key_version: keyVersion,
      };
    });
    // `pairs` is in cycle order. Insert sorted by the random row ids instead, so
    // the physical row order on disk can't be read back as the chain.
    await tx`INSERT INTO assignments ${tx(rows.sort((a, b) => a.id.localeCompare(b.id)))}`;

    await transition(tx, admin, "registration_closed", "generated");
    await writeAudit(tx, {
      actor: admin,
      action: "draw.generated",
      metadata: { participants: ids.length, exclusions: exclusions.length },
    });
    return { participants: ids.length };
  });
}

export async function lockAssignments(admin: SessionUser): Promise<void> {
  assertAdmin(admin);
  await db().begin(async (tx) => {
    await transition(tx, admin, "generated", "locked");
    await tx`UPDATE generations SET locked_at = now() WHERE status = 'active'`;
    await writeAudit(tx, { actor: admin, action: "draw.locked" });
  });
}

/**
 * The Big Reveal: after this every member sees the whole draw (who was whose
 * Santa) and who wrote each hint. There is no way back, so it needs the typed
 * confirmation, and only a locked draw can be revealed.
 */
export async function revealDraw(admin: SessionUser, confirmation: unknown): Promise<void> {
  assertAdmin(admin);
  if (confirmation !== REVEAL_CONFIRMATION) throw new UserError(`Type ${REVEAL_CONFIRMATION} to confirm.`);
  await db().begin(async (tx) => {
    const [s] = await tx<{ state: EventState }[]>`SELECT state FROM event_settings FOR UPDATE`;
    if (s.state === "revealed") throw new UserError("The Big Reveal has already happened.");
    if (s.state !== "locked") throw new UserError("Lock the draw before the Big Reveal.");
    await transition(tx, admin, "locked", "revealed");
    await writeAudit(tx, { actor: admin, action: "draw.revealed" });
  });
}

/**
 * Throws away the draw (and any messages sent under it) and goes back to
 * "registration closed". Only before Lock; afterwards only through break-glass.
 */
export async function resetAssignments(admin: SessionUser, confirmation: unknown): Promise<void> {
  assertAdmin(admin);
  if (confirmation !== RESET_CONFIRMATION) throw new UserError(`Type ${RESET_CONFIRMATION} to confirm.`);
  await db().begin(async (tx) => {
    const [s] = await tx<{ state: EventState }[]>`SELECT state FROM event_settings FOR UPDATE`;
    if (s.state === "locked" || s.state === "revealed") {
      throw new UserError("The draw is locked. It can only be reset through Emergency Access.");
    }
    if (s.state !== "generated") throw new UserError("There is no draw to reset.");
    const spun = await discardDraw(tx, admin, s.state);
    await writeAudit(tx, { actor: admin, action: "draw.reset", metadata: { alreadySpun: spun } });
  });
}

/**
 * Deletes the live draw and returns to "registration closed" inside the
 * caller's transaction (which must hold the settings row lock). Returns how
 * many people had already spun.
 */
export async function discardDraw(tx: postgres.TransactionSql, admin: SessionUser, from: EventState): Promise<number> {
  const [{ spun }] = await tx<{ spun: number }[]>`
    SELECT count(*)::int AS spun FROM assignments a JOIN generations g ON g.id = a.generation_id
    WHERE g.status = 'active' AND a.spun_at IS NOT NULL`;
  const [gen] = await tx<{ id: string }[]>`
    UPDATE generations SET status = 'reset', reset_at = now() WHERE status = 'active' RETURNING id`;
  if (gen) {
    await tx`DELETE FROM assignments WHERE generation_id = ${gen.id}`;
    // The hints were clues about Santas who no longer exist.
    await tx`DELETE FROM hints WHERE generation_id = ${gen.id}`;
  }
  await transition(tx, admin, from, "registration_closed");
  return spun;
}
