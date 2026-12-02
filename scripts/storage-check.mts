// Usage: npm run storage:check   (reads .env.local; prints no credentials)
// Uploads a small text file to the "uploads" bucket with the Files SDK, lists
// the bucket and reads the file back.
import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";

const BUCKET = "uploads";
const KEY = "checks/hello-from-santa.txt";

async function main() {
  const missing = ["AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_ENDPOINT_URL_S3"].filter((k) => !process.env[k]);
  if (missing.length) throw new Error(`Missing env vars: ${missing.join(", ")} (run neon deploy or neon env pull)`);

  const files = new Files({ adapter: neon({ bucket: BUCKET }) });
  const body = `Ho ho ho! RBS Secret Santa storage check at ${new Date().toISOString()}\n`;

  const uploaded = await files.upload(KEY, body, { contentType: "text/plain; charset=utf-8" });
  console.log(`uploaded  ${BUCKET}/${uploaded.key} (${uploaded.size} bytes)`);

  const { items } = await files.list();
  console.log(`listed    ${BUCKET}: ${items.length} object(s)`);
  for (const item of items) console.log(`          - ${item.key} (${item.size} bytes)`);

  const file = await files.download(KEY);
  const text = await file.text();
  console.log(`read back ${KEY}:\n          ${text.trim()}`);
  if (text !== body) throw new Error("read-back content does not match what was uploaded");
  console.log("ok: contents match");
}

main().catch((err: unknown) => {
  console.error("storage check failed:", err instanceof Error ? `${err.name}: ${err.message}` : err);
  process.exit(1);
});
