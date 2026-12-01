import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { createHash, createHmac, pbkdf2Sync, randomBytes } from "node:crypto";
import postgres from "postgres";

const MIGRATIONS_DIR = path.join(import.meta.dirname, "..", "..", "db", "migrations");

/**
 * Applies pending SQL migrations in filename order, each in its own
 * transaction, then (optionally) gives santa_app its login password.
 * Must run as the database owner, never as santa_app.
 */
export async function migrate(ownerUrl: string, appPassword?: string, log = console.log) {
  const sql = postgres(ownerUrl, { max: 1, onnotice: () => {} });
  try {
    await sql.unsafe(`
      CREATE SCHEMA IF NOT EXISTS santa_meta;
      REVOKE ALL ON SCHEMA santa_meta FROM PUBLIC;
      CREATE TABLE IF NOT EXISTS santa_meta.schema_migrations (
        name text PRIMARY KEY,
        applied_at timestamptz NOT NULL DEFAULT now()
      );
    `).simple();

    const applied = new Set(
      (await sql<{ name: string }[]>`SELECT name FROM santa_meta.schema_migrations`).map((r) => r.name),
    );
    const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith(".sql")).sort();

    for (const file of files) {
      if (applied.has(file)) continue;
      const body = await readFile(path.join(MIGRATIONS_DIR, file), "utf8");
      await sql.begin(async (tx) => {
        await tx.unsafe(body).simple();
        await tx`INSERT INTO santa_meta.schema_migrations (name) VALUES (${file})`;
      });
      log(`applied ${file}`);
    }

    if (appPassword) {
      // DDL cannot take bind parameters, so send a SCRAM verifier instead of the
      // plaintext: even with statement logging on, the password never hits the logs.
      const setPassword = (value: string) =>
        sql.unsafe(`ALTER ROLE santa_app LOGIN PASSWORD '${value.replaceAll("'", "''")}'`);
      try {
        await setPassword(scramVerifier(appPassword));
      } catch (err) {
        // Neon's control plane only accepts plaintext passwords (sent over TLS).
        if (!(err instanceof Error) || !err.message.includes("plaintext")) throw err;
        await setPassword(appPassword);
      }
      log("santa_app login enabled");
    }
  } finally {
    await sql.end();
  }
}

/** RFC 5802 / RFC 7677 verifier in the format Postgres stores in pg_authid. */
export function scramVerifier(password: string, iterations = 4096): string {
  const salt = randomBytes(16);
  const salted = pbkdf2Sync(password.normalize("NFKC"), salt, iterations, 32, "sha256");
  const clientKey = createHmac("sha256", salted).update("Client Key").digest();
  const storedKey = createHash("sha256").update(clientKey).digest();
  const serverKey = createHmac("sha256", salted).update("Server Key").digest();
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey.toString("base64")}:${serverKey.toString("base64")}`;
}
