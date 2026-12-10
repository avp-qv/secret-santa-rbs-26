import "server-only";
import type { SessionUser } from "../auth/sessions";
import { db } from "../db";
import { assertAdmin } from "../guards";

export type AuditEntry = {
  id: string;
  createdAt: Date;
  actor: string | null;
  action: string;
  target: string | null;
  reason: string | null;
  metadata: Record<string, unknown>;
};

/** Action prefixes the viewer can filter by. */
export const AUDIT_CATEGORIES = ["break_glass", "draw", "registration", "user", "admin", "message", "hint", "wishlist", "dinner", "activity", "settings"] as const;
export type AuditCategory = (typeof AUDIT_CATEGORIES)[number];

/**
 * The newest audit entries (read-only; the table itself is append-only).
 * By design entries never contain a pairing, password or message text.
 */
export async function listAudit(admin: SessionUser, category: string | undefined, limit = 300): Promise<AuditEntry[]> {
  assertAdmin(admin);
  const prefix = AUDIT_CATEGORIES.find((c) => c === category);
  const sql = db();
  const rows = await sql<
    { id: string; created_at: Date; actor_label: string | null; action: string; target_label: string | null; reason: string | null; metadata: Record<string, unknown> }[]
  >`
    SELECT id::text, created_at, actor_label, action, target_label, reason, metadata
    FROM audit_log
    ${prefix ? sql`WHERE action LIKE ${prefix + ".%"}` : sql``}
    ORDER BY audit_log.id DESC
    LIMIT ${Math.min(Math.max(limit, 1), 1000)}`;
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    actor: r.actor_label,
    action: r.action,
    target: r.target_label,
    reason: r.reason,
    metadata: r.metadata,
  }));
}
