import "server-only";
import type postgres from "postgres";

export type AuditActor = { id: string; username: string } | { cli: true };

export type AuditEntry = {
  actor: AuditActor;
  action: string;
  target?: { id: string; username: string };
  reason?: string;
  /** Counts and flags only. Never a pairing, password or message body. */
  metadata?: Record<string, string | number | boolean>;
};

/** Append an audit row inside the caller's transaction. */
export async function writeAudit(tx: postgres.TransactionSql, e: AuditEntry): Promise<void> {
  const actorId = "cli" in e.actor ? null : e.actor.id;
  const actorLabel = "cli" in e.actor ? "command line" : e.actor.username;
  await tx`
    INSERT INTO audit_log (actor_id, actor_label, action, target_user_id, target_label, reason, metadata)
    VALUES (${actorId}, ${actorLabel}, ${e.action}, ${e.target?.id ?? null}, ${e.target?.username ?? null},
            ${e.reason ?? null}, ${tx.json(e.metadata ?? {})})`;
}
