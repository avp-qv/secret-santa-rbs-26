import postgres from "postgres";

export const PROBE_ROLE = "santa_probe";
export const PROBE_PASSWORD = "probe-password-for-tests-only";

export function testOwnerUrl(): string {
  const url = process.env.TEST_DATABASE_OWNER_URL;
  if (!url) throw new Error("TEST_DATABASE_OWNER_URL is not set (put it in .env.test.local)");
  // Second line of defence (vitest.config.mts checks too): the setup drops this database's schema.
  if (!/test/i.test(new URL(url).pathname)) throw new Error("Refusing to use a database whose name doesn't contain \"test\".");
  return url;
}

function withCredentials(user: string, password: string): string {
  const url = new URL(testOwnerUrl());
  url.username = user;
  url.password = password;
  return url.toString();
}

const opts = { max: 2, onnotice: () => {} };

/** Migration owner: trusted, used only to arrange fixtures. */
export const ownerSql = () => postgres(testOwnerUrl(), opts);

/** The app server's least-privilege role. */
export const appSql = () => postgres(withCredentials("santa_app", process.env.APP_DB_PASSWORD ?? ""), opts);

/**
 * Any other database login (stands in for a leaked hosting-provider API role
 * or a participant who somehow got DB credentials). Must get nothing.
 */
export const probeSql = () => postgres(withCredentials(PROBE_ROLE, PROBE_PASSWORD), opts);

/** Ends the app's pooled connection (src/lib/server/db) so the test process can exit. */
export async function closeAppDb(): Promise<void> {
  const g = globalThis as unknown as { __santaSql?: postgres.Sql };
  await g.__santaSql?.end();
  g.__santaSql = undefined;
}

let seq = 0;
/** A username that is unique across test files and runs. */
export function uniqueUsername(prefix = "user"): string {
  seq += 1;
  return `${prefix}_${process.pid.toString(36)}_${seq}_${Math.random().toString(36).slice(2, 6)}`.slice(0, 32);
}
