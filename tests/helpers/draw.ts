import type postgres from "postgres";
import type { SessionUser } from "@/lib/server/auth/sessions";
import { assignmentAad, open } from "@/lib/server/crypto";
import { makeUser } from "./users";

/**
 * A clean event with exactly `n` active members (the first is an admin) and
 * registration closed. Everyone else in the test database is disabled.
 */
export async function freshEvent(owner: postgres.Sql, n: number): Promise<{ admin: SessionUser; players: SessionUser[] }> {
  await owner`DELETE FROM santa.generations`; // cascades to assignments and messages
  await owner`UPDATE santa.users SET status = 'disabled' WHERE status <> 'disabled'`;
  await owner`UPDATE santa.event_settings SET state = 'registration_closed', exclusions_enabled = false, wishlist_locked = false`;
  const admin = await makeUser(owner, { role: "admin", displayName: "Admin" });
  const players = [admin];
  for (let i = 1; i < n; i++) players.push(await makeUser(owner, { displayName: `Player ${i}` }));
  return { admin, players };
}

/** Puts the event back the way other test files expect it. */
export async function resetEvent(owner: postgres.Sql): Promise<void> {
  await owner`DELETE FROM santa.generations`;
  await owner`UPDATE santa.event_settings SET state = 'registration_open', exclusions_enabled = false`;
}

export async function activeGenerationId(owner: postgres.Sql): Promise<string> {
  const [g] = await owner<{ id: string }[]>`SELECT id FROM santa.generations WHERE status = 'active'`;
  return g.id;
}

/** Test-only: decrypt the whole stored draw, to check it independently. */
export async function storedPairs(owner: postgres.Sql): Promise<{ rowId: string; santa: string; child: string }[]> {
  const rows = await owner<{ id: string; santa_ct: Buffer; child_ct: Buffer; key_version: number; version: number }[]>`
    SELECT a.id, a.santa_ct, a.child_ct, a.key_version, a.version
    FROM santa.assignments a JOIN santa.generations g ON g.id = a.generation_id WHERE g.status = 'active'`;
  return rows.map((r) => ({
    rowId: r.id,
    santa: open(r.santa_ct, assignmentAad(r.id, "santa", r.version), r.key_version),
    child: open(r.child_ct, assignmentAad(r.id, "child", r.version), r.key_version),
  }));
}
