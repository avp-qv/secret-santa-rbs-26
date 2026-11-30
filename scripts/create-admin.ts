// Creates or promotes an admin account.
//
//   npm run admin:create -- <username> "<Display Name>" [--reset-password]
//
// A new account gets a one-time temporary password (printed once) that must be
// changed at first login. An existing account is promoted to admin and
// approved; its password is only replaced with --reset-password.
import { writeAudit } from "@/lib/server/audit";
import { usernameSchema } from "@/lib/server/auth/accounts";
import { revokeAllSessions } from "@/lib/server/auth/sessions";
import { db } from "@/lib/server/db";
import { generateTempPassword, hashPassword } from "@/lib/server/password";

async function main() {
  const args = process.argv.slice(2);
  const resetFlag = args.includes("--reset-password");
  const [rawUsername, rawName] = args.filter((a) => !a.startsWith("--"));
  const username = usernameSchema.safeParse(rawUsername ?? "");
  if (!username.success) {
    console.error('usage: npm run admin:create -- <username> "<Display Name>" [--reset-password]');
    console.error(username.error.issues[0]?.message);
    process.exit(1);
  }

  const sql = db();
  const [existing] = await sql<{ id: string }[]>`SELECT id FROM users WHERE username = ${username.data}`;
  const tempPassword = !existing || resetFlag ? generateTempPassword() : undefined;
  const passwordHash = tempPassword ? await hashPassword(tempPassword) : undefined;

  await sql.begin(async (tx) => {
    let id: string;
    if (existing) {
      id = existing.id;
      await tx`
        UPDATE users SET role = 'admin', status = 'active', approved_at = coalesce(approved_at, now())
        WHERE id = ${id}`;
      if (passwordHash) {
        await tx`
          UPDATE users SET password_hash = ${passwordHash}, must_change_password = true, password_reset_at = now()
          WHERE id = ${id}`;
        await revokeAllSessions(id, tx);
      }
    } else {
      const displayName = (rawName ?? "").trim();
      if (!displayName || displayName.length > 60) throw new Error("A display name (1-60 characters) is required for a new admin.");
      const [row] = await tx<{ id: string }[]>`
        INSERT INTO users (username, display_name, password_hash, must_change_password, role, status, approved_at)
        VALUES (${username.data}, ${displayName}, ${passwordHash!}, true, 'admin', 'active', now())
        RETURNING id`;
      id = row.id;
    }
    await writeAudit(tx, {
      actor: { cli: true },
      action: existing ? "admin.promoted" : "admin.created",
      target: { id, username: username.data },
      metadata: { passwordReset: Boolean(passwordHash) },
    });
  });

  console.log(existing ? `@${username.data} is now an admin.` : `Created admin @${username.data}.`);
  if (tempPassword) {
    console.log(`Temporary password (shown once, must be changed at first login): ${tempPassword}`);
  }
}

main()
  .catch((err: unknown) => {
    console.error("failed:", err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => db().end());
