import "server-only";
import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";
import { storageConfig } from "../storage-config";

// Neon Object Storage. The bucket is declared in neon.ts and is private: every
// read goes through the app, which checks who is asking. The endpoint and keys
// are passed explicitly (see storage-config.ts for why not the AWS_* chain).

export const BUCKET = "uploads";

let files: Files | undefined;
function bucket(): Files {
  files ??= new Files({ adapter: neon({ bucket: BUCKET, ...storageConfig() }) });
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
