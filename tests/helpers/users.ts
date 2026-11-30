import type postgres from "postgres";
import type { SessionUser } from "@/lib/server/auth/sessions";
import { uniqueUsername } from "./db";

/** Inserts a user directly (as the owner) and returns it shaped like a session user. */
export async function makeUser(
  owner: postgres.Sql,
  opts: { role?: "participant" | "admin"; status?: "pending" | "active" | "disabled"; displayName?: string } = {},
): Promise<SessionUser> {
  const role = opts.role ?? "participant";
  const status = opts.status ?? "active";
  const username = uniqueUsername(role === "admin" ? "admin" : "user");
  const displayName = opts.displayName ?? username;
  const [row] = await owner<{ id: string }[]>`
    INSERT INTO santa.users (username, display_name, password_hash, role, status)
    VALUES (${username}, ${displayName}, 'not-a-real-hash', ${role}, ${status})
    RETURNING id`;
  return {
    id: row.id,
    username,
    displayName,
    role,
    status,
    isRemote: false,
    mustChangePassword: false,
    passwordResetAt: null,
  };
}
