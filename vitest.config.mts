import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";

// Tests read .env.test.local when it exists. It holds only the test database,
// so the app's real credentials in .env.local never reach the test process.
// Without it, .env.local is used (the original all-local setup).
const ENV_FILE = existsSync(".env.test.local") ? ".env.test.local" : ".env.local";
if (existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

const TEST_DB = process.env.TEST_DATABASE_OWNER_URL;
const sameDatabase = (a: string, b: string) => {
  const [x, y] = [new URL(a), new URL(b)];
  return x.host === y.host && x.pathname === y.pathname;
};
if (TEST_DB) {
  // The db test setup drops and rebuilds the schema: never let it near real data.
  const name = new URL(TEST_DB).pathname.slice(1);
  if (!/test/i.test(name)) throw new Error(`Refusing to run the DB tests against "${name}": the test database's name must contain "test".`);
  for (const key of ["DATABASE_OWNER_URL", "DATABASE_URL"]) {
    const app = process.env[key];
    if (app && sameDatabase(app, TEST_DB)) throw new Error(`Refusing to run the DB tests: TEST_DATABASE_OWNER_URL points at the app database (${key}).`);
  }
} else {
  console.warn("\n[db tests skipped] TEST_DATABASE_OWNER_URL is not set. Put it in .env.test.local to run them.\n");
}

const alias = {
  "@": path.resolve(import.meta.dirname, "src"),
  // The real package throws outside a React Server Components build.
  "server-only": path.resolve(import.meta.dirname, "tests/stubs/server-only.ts"),
};

// Fixed test-only key so tests never depend on a real secret.
const TEST_MASTER_KEY = Buffer.alloc(32, 7).toString("base64");

/** The app's own connection (santa_app role), pointed at the test database. */
function testAppDatabaseUrl(): string {
  const owner = process.env.TEST_DATABASE_OWNER_URL;
  if (!owner) return "postgres://missing-TEST_DATABASE_OWNER_URL@127.0.0.1:1/none";
  const url = new URL(owner);
  url.username = "santa_app";
  url.password = process.env.APP_DB_PASSWORD ?? "";
  return url.toString();
}

export default defineConfig({
  test: {
    projects: [
      {
        resolve: { alias },
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          env: {
            SANTA_MASTER_KEY: TEST_MASTER_KEY,
            SANTA_KEY_VERSION: "1",
            DATABASE_URL: "postgres://unused@127.0.0.1:1/unused",
          },
        },
      },
      // Only when a test database is configured (see the check at the top).
      ...(TEST_DB
        ? [
            {
              resolve: { alias },
              test: {
                name: "db",
                include: ["tests/db/**/*.test.ts"],
                globalSetup: ["tests/setup/db-global.ts"],
                fileParallelism: false,
                testTimeout: 20_000,
                hookTimeout: 60_000,
                env: {
                  SANTA_MASTER_KEY: TEST_MASTER_KEY,
                  SANTA_KEY_VERSION: "1",
                  DATABASE_URL: testAppDatabaseUrl(),
                },
              },
            },
          ]
        : []),
    ],
  },
});
