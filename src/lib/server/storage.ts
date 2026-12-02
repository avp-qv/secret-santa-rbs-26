import "server-only";
import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";

// Neon Object Storage. The bucket is declared in neon.ts and is private: every
// read goes through the app, which checks who is asking. The adapter takes the
// branch's endpoint and credentials from the AWS_* variables Neon provides.

export const BUCKET = "uploads";

let files: Files | undefined;
function bucket(): Files {
  files ??= new Files({ adapter: neon({ bucket: BUCKET }) });
  return files;
}

export async function putObject(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
  await bucket().upload(key, bytes, { contentType });
}

export async function getObject(key: string): Promise<Uint8Array> {
  const file = await bucket().download(key);
  return new Uint8Array(await file.arrayBuffer());
}

export async function deleteObject(key: string): Promise<void> {
  await bucket().delete(key);
}
