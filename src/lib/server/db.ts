import "server-only";
import postgres from "postgres";
import { serverEnv } from "./env";

// Reuse one pool across hot reloads in dev and across invocations of a warm
// serverless instance.
const globalForDb = globalThis as unknown as { __santaSql?: postgres.Sql };

/** Connection pool as the least-privilege `santa_app` role. */
export function db(): postgres.Sql {
  globalForDb.__santaSql ??= postgres(serverEnv().DATABASE_URL, {
    max: process.env.VERCEL ? 2 : 5,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
    connection: { application_name: "rbs-secret-santa" },
  });
  return globalForDb.__santaSql;
}
