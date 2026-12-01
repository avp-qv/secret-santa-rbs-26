import "server-only";
import { z } from "zod";
import { writeAudit } from "../audit";
import type { SessionUser } from "../auth/sessions";
import { assignmentAad, messageAad, open } from "../crypto";
import { db } from "../db";
import { UserError } from "../errors";
import { assertAdmin } from "../guards";

/**
 * A reported message as the admin sees it: the text and times only. Nothing
 * here identifies the sender or the recipient, and neither does the audit log.
 */
export type Report = {
  id: string;
  body: string;
  sentAt: Date;
  reportedAt: Date;
  reason: string;
  status: "open" | "dismissed" | "message_hidden";
  messageHidden: boolean;
};

export async function listReports(admin: SessionUser): Promise<Report[]> {
  assertAdmin(admin);
  const rows = await db()<
    {
      id: string;
      reason: string;
      status: Report["status"];
      created_at: Date;
      message_id: string;
      body_ct: Buffer;
      key_version: number;
      sent_at: Date;
      hidden: boolean;
    }[]
  >`
    SELECT r.id, r.reason, r.status, r.created_at,
           m.id AS message_id, m.body_ct, m.key_version, m.created_at AS sent_at, (m.hidden_at IS NOT NULL) AS hidden
    FROM message_reports r JOIN messages m ON m.id = r.message_id
    ORDER BY (r.status = 'open') DESC, r.created_at DESC`;
  return rows.map((r) => ({
    id: r.id,
    body: open(r.body_ct, messageAad(r.message_id), r.key_version),
    sentAt: r.sent_at,
    reportedAt: r.created_at,
    reason: r.reason,
    status: r.status,
    messageHidden: r.hidden,
  }));
}

const resolveSchema = z.object({
  reportId: z.uuid(),
  action: z.enum(["dismiss", "hide", "hide_and_warn"]),
});

/**
 * dismiss: keep the message, close the report.
 * hide: the recipient no longer sees it (the sender sees it marked hidden).
 * hide_and_warn: also sends the sender a private warning. The server finds the
 *   sender from the assignment row and writes the notice directly; the admin
 *   is never told who it went to, and the audit entry has no target.
 */
export async function resolveReport(admin: SessionUser, input: { reportId: unknown; action: unknown }): Promise<void> {
  assertAdmin(admin);
  const parsed = resolveSchema.safeParse(input);
  if (!parsed.success) throw new UserError("Unknown report or action.");
  const { reportId, action } = parsed.data;

  await db().begin(async (tx) => {
    const [r] = await tx<{ message_id: string; assignment_id: string; assignment_version: number; from_santa: boolean }[]>`
      SELECT r.message_id, m.assignment_id, m.assignment_version, m.from_santa
      FROM message_reports r JOIN messages m ON m.id = r.message_id
      WHERE r.id = ${reportId} FOR UPDATE OF r`;
    if (!r) throw new UserError("That report no longer exists.");

    if (action === "dismiss") {
      await tx`UPDATE message_reports SET status = 'dismissed', resolved_by = ${admin.id}, resolved_at = now() WHERE id = ${reportId}`;
      await writeAudit(tx, { actor: admin, action: "message.report_dismissed" });
      return;
    }

    let senderId: string | undefined;
    if (action === "hide_and_warn") {
      const [a] = await tx<{ id: string; santa_ct: Buffer; child_ct: Buffer; key_version: number; version: number }[]>`
        SELECT id, santa_ct, child_ct, key_version, version FROM assignments WHERE id = ${r.assignment_id}`;
      // A row's Santa never changes, but its Child can: if the Child has changed
      // since they wrote the message, the stored Child is no longer the sender,
      // so there is nobody we can safely warn.
      if (!a || (!r.from_santa && a.version !== r.assignment_version)) {
        throw new UserError("This sender can no longer be warned (their assignment changed). You can still hide the message.");
      }
      const field = r.from_santa ? "santa" : "child";
      senderId = open(r.from_santa ? a.santa_ct : a.child_ct, assignmentAad(a.id, field, a.version), a.key_version);
    }

    await tx`UPDATE messages SET hidden_at = coalesce(hidden_at, now()) WHERE id = ${r.message_id}`;
    await tx`UPDATE message_reports SET status = 'message_hidden', resolved_by = ${admin.id}, resolved_at = now() WHERE id = ${reportId}`;
    await writeAudit(tx, { actor: admin, action: "message.hidden" });

    if (senderId) {
      await tx`INSERT INTO user_notices (user_id, kind) VALUES (${senderId}, 'moderation_warning')`;
      await writeAudit(tx, { actor: admin, action: "message.sender_warned" });
    }
  });
}
