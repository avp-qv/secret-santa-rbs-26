import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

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
    ],
  },
});
