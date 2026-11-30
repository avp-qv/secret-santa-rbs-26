// Usage: npm run db:migrate   (reads .env.local if present)
import { migrate } from "./lib/migrator";

const ownerUrl = process.env.DATABASE_OWNER_URL;
const appPassword = process.env.APP_DB_PASSWORD;

if (!ownerUrl) {
  console.error("DATABASE_OWNER_URL is not set");
  process.exit(1);
}

migrate(ownerUrl, appPassword || undefined).catch((err: unknown) => {
  console.error("migration failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
