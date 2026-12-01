import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type postgres from "postgres";
import { db } from "../db";

export const SESSION_TTL_DAYS = 30;

export type SessionUser = {
  id: string;
  username: string;
  displayName: string;
  role: "participant" | "admin";
  status: "pending" | "active" | "disabled";
  isRemote: boolean;
  mustChangePassword: boolean;
  passwordResetAt: Date | null;
};

const hashToken = (token: string) => createHash("sha256").update(token, "utf8").digest();

/** Creates a session and returns the raw token (only ever stored in the cookie). */
export async function createSession(userId: string, sql: postgres.Sql | postgres.TransactionSql = db()): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  // Logins are rare, so this is where expired rows get swept.
  await sql`DELETE FROM sessions WHERE expires_at < now()`;
  await sql`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'`;
  await sql`
    INSERT INTO sessions (token_hash, user_id, expires_at)
    VALUES (${hashToken(token)}, ${userId}, now() + make_interval(days => ${SESSION_TTL_DAYS}))`;
  return token;
}

/** Resolves a cookie token to its user, or null if unknown, expired or disabled. */
export async function findSessionUser(token: string | undefined): Promise<SessionUser | null> {
  if (!token || token.length > 100) return null;
  const [row] = await db()<SessionUser[]>`
    SELECT u.id, u.username, u.display_name AS "displayName", u.role, u.status,
           u.is_remote AS "isRemote", u.must_change_password AS "mustChangePassword",
           u.password_reset_at AS "passwordResetAt"
    FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ${hashToken(token)} AND s.expires_at > now() AND u.status <> 'disabled'`;
  return row ?? null;
}

export async function revokeSession(token: string): Promise<void> {
  await db()`DELETE FROM sessions WHERE token_hash = ${hashToken(token)}`;
}

export async function revokeAllSessions(userId: string, sql: postgres.Sql | postgres.TransactionSql = db()): Promise<void> {
  await sql`DELETE FROM sessions WHERE user_id = ${userId}`;
}
