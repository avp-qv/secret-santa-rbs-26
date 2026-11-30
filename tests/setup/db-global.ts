import { migrate } from "../../scripts/lib/migrator";
import { ownerSql, PROBE_PASSWORD, PROBE_ROLE, testOwnerUrl } from "../helpers/db";

// Rebuilds the test database from the migrations before the db test run.
export async function setup() {
  if (!process.env.APP_DB_PASSWORD) throw new Error("APP_DB_PASSWORD is not set");

  const sql = ownerSql();
  try {
    await sql.unsafe(`
      DROP SCHEMA IF EXISTS santa CASCADE;
      DROP SCHEMA IF EXISTS santa_meta CASCADE;
    `).simple();
    await sql.unsafe(`
      DO $$ BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${PROBE_ROLE}') THEN
          CREATE ROLE ${PROBE_ROLE} LOGIN PASSWORD '${PROBE_PASSWORD}';
        END IF;
      END $$;
    `).simple();
  } finally {
    await sql.end();
  }

  await migrate(testOwnerUrl(), process.env.APP_DB_PASSWORD, () => {});
}
