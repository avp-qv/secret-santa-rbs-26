import "server-only";
import { randomUUID } from "node:crypto";
import type postgres from "postgres";
import { z } from "zod";
import { writeAudit } from "../audit";
import { revokeAllSessions, type SessionUser } from "../auth/sessions";
import { assignmentAad, assignmentTag, currentKeyVersion, open, seal } from "../crypto";
import { UserError } from "../errors";
import { db } from "../db";
import type { EventState } from "../event";
import { assertAdmin } from "../guards";
import { MIN_PARTICIPANTS } from "./admin";
import { secureShuffle } from "./cycle";
import { DRAWN_STATES } from "./state";

// Changing the draw after names are drawn, without anyone (admins included)
// seeing a pairing. Both operations re-point exactly one Santa's row, bump its
// version, clear its spin and flag "your assignment changed" for that Santa
// only. The Child on the other side is never told (that would reveal who their
// Santa is or was), and their messages follow them to their new Santa.

type Row = { id: string; santa_ct: Buffer; child_ct: Buffer; key_version: number; version: number };

const idSchema = z.uuid();

function decrypt(row: Row): { santa: string; child: string } {
  return {
    santa: open(row.santa_ct, assignmentAad(row.id, "santa", row.version), row.key_version),
    child: open(row.child_ct, assignmentAad(row.id, "child", row.version), row.key_version),
  };
}

function sealed(rowId: string, version: number, santa: string, child: string) {
  return {
    santa_ct: seal(santa, assignmentAad(rowId, "santa", version)),
    child_ct: seal(child, assignmentAad(rowId, "child", version)),
    key_version: currentKeyVersion(),
  };
}

async function lockDraw(tx: postgres.TransactionSql) {
  const [s] = await tx<{ state: EventState; exclusions_enabled: boolean }[]>`
    SELECT state, exclusions_enabled FROM event_settings FOR UPDATE`;
  if (!DRAWN_STATES.includes(s.state)) {
    throw new UserError("This is only for after names are drawn. Before that, just approve or disable accounts.");
  }
  const [gen] = await tx<{ id: string }[]>`SELECT id FROM generations WHERE status = 'active' FOR UPDATE`;
  if (!gen) throw new UserError("There is no active draw.");
  const isExcluded = async (a: string, b: string) => {
    if (!s.exclusions_enabled) return false;
    const [x, y] = a < b ? [a, b] : [b, a];
    return (await tx`SELECT 1 FROM exclusions WHERE a_id = ${x} AND b_id = ${y}`).length > 0;
  };
  return { generationId: gen.id, isExcluded };
}

async function rowByTag(tx: postgres.TransactionSql, generationId: string, kind: "santa" | "child", userId: string) {
  const tag = assignmentTag(kind, generationId, userId);
  const column = kind === "santa" ? tx`santa_tag` : tx`child_tag`;
  const [row] = await tx<Row[]>`
    SELECT id, santa_ct, child_ct, key_version, version FROM assignments
    WHERE generation_id = ${generationId} AND ${column} = ${tag} FOR UPDATE`;
  return row;
}

async function loadUser(tx: postgres.TransactionSql, userId: unknown) {
  const id = idSchema.safeParse(userId);
  if (!id.success) throw new UserError("Unknown person.");
  const [u] = await tx<{ id: string; username: string; role: string; status: string }[]>`
    SELECT id, username, role, status FROM users WHERE id = ${id.data} FOR UPDATE`;
  if (!u) throw new UserError("Unknown person.");
  return u;
}

/**
 * X leaves the draw: S→X→C becomes S→C. S is told their assignment changed and
 * spins again; C's messages (written to X) move to S. X's account is disabled.
 */
export async function dropOut(admin: SessionUser, userId: unknown): Promise<void> {
  assertAdmin(admin);
  await db().begin(async (tx) => {
    const { generationId, isExcluded } = await lockDraw(tx);
    const x = await loadUser(tx, userId);
    if (x.role === "admin") throw new UserError("Admins can't be dropped out here.");

    const xRow = await rowByTag(tx, generationId, "santa", x.id); // X → C
    const sRow = await rowByTag(tx, generationId, "child", x.id); // S → X
    if (!xRow || !sRow) throw new UserError("They aren't in the current draw.");
    const [{ n }] = await tx<{ n: number }[]>`SELECT count(*)::int AS n FROM assignments WHERE generation_id = ${generationId}`;
    if (n - 1 < MIN_PARTICIPANTS) throw new UserError(`At least ${MIN_PARTICIPANTS} people must stay in the draw.`);

    const { santa: xSelf, child: c } = decrypt(xRow);
    const { santa: s, child: sChild } = decrypt(sRow);
    if (xSelf !== x.id || sChild !== x.id || s === c) throw new Error("assignment integrity check failed");
    if (await isExcluded(s, c)) {
      throw new UserError("Dropping them out would pair two people who are excluded from each other.");
    }

    const v = sRow.version + 1;
    // C's messages were written to "my Santa": they follow C to S.
    await tx`
      UPDATE messages SET assignment_id = ${sRow.id}, assignment_version = ${v}
      WHERE assignment_id = ${xRow.id} AND assignment_version = ${xRow.version} AND NOT from_santa`;
    // Delete X's row before re-pointing S, so C's child tag is free (unique per draw).
    await tx`DELETE FROM assignments WHERE id = ${xRow.id}`;
    await tx`
      UPDATE assignments SET ${tx({ ...sealed(sRow.id, v, s, c), version: v, child_tag: assignmentTag("child", generationId, c) })},
             spun_at = NULL, santa_notice_pending = true
      WHERE id = ${sRow.id}`;
    await tx`UPDATE generations SET participant_count = participant_count - 1 WHERE id = ${generationId}`;
    await tx`UPDATE users SET status = 'disabled' WHERE id = ${x.id}`;
    await revokeAllSessions(x.id, tx);
    await writeAudit(tx, { actor: admin, action: "draw.drop_out", target: x });
  });
}

/**
 * L joins the draw: a uniformly random link A→B becomes A→L→B (which keeps the
 * draw uniform over all cycles). A is told their assignment changed and spins
 * again; B's messages (written to A) move to L, B's new Santa.
 */
export async function lateJoin(admin: SessionUser, userId: unknown): Promise<void> {
  assertAdmin(admin);
  await db().begin(async (tx) => {
    const { generationId, isExcluded } = await lockDraw(tx);
    const l = await loadUser(tx, userId);
    if (await rowByTag(tx, generationId, "santa", l.id)) throw new UserError("They're already in the draw.");

    const rows = await tx<Row[]>`
      SELECT id, santa_ct, child_ct, key_version, version FROM assignments
      WHERE generation_id = ${generationId} FOR UPDATE`;
    let chosen: { row: Row; a: string; b: string } | undefined;
    for (const row of secureShuffle(rows)) {
      const { santa: a, child: b } = decrypt(row);
      if (!(await isExcluded(a, l.id)) && !(await isExcluded(l.id, b))) {
        chosen = { row, a, b };
        break;
      }
    }
    if (!chosen) throw new UserError("There's nowhere to add them without breaking an exclusion.");
    const { row: aRow, a, b } = chosen;

    const v = aRow.version + 1;
    // Re-point A first, so B's child tag is free for L's new row.
    await tx`
      UPDATE assignments SET ${tx({ ...sealed(aRow.id, v, a, l.id), version: v, child_tag: assignmentTag("child", generationId, l.id) })},
             spun_at = NULL, santa_notice_pending = true
      WHERE id = ${aRow.id}`;
    const lRowId = randomUUID();
    await tx`
      INSERT INTO assignments ${tx({
        id: lRowId,
        generation_id: generationId,
        santa_tag: assignmentTag("santa", generationId, l.id),
        child_tag: assignmentTag("child", generationId, b),
        version: 1,
        ...sealed(lRowId, 1, l.id, b),
      })}`;
    // B's messages were written to "my Santa": they follow B to L.
    await tx`
      UPDATE messages SET assignment_id = ${lRowId}, assignment_version = 1
      WHERE assignment_id = ${aRow.id} AND assignment_version = ${aRow.version} AND NOT from_santa`;
    await tx`UPDATE generations SET participant_count = participant_count + 1 WHERE id = ${generationId}`;
    await tx`
      UPDATE users SET status = 'active', approved_at = coalesce(approved_at, now()), approved_by = coalesce(approved_by, ${admin.id})
      WHERE id = ${l.id}`;
    await writeAudit(tx, { actor: admin, action: "draw.late_join", target: l });
  });
}
