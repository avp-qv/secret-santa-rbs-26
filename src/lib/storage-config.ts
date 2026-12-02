// Where the Neon bucket is and how to sign in to it.
//
// The app reads NEON_STORAGE_* and passes them to the client explicitly. On
// Vercel the functions run on AWS Lambda, which fills AWS_ACCESS_KEY_ID,
// AWS_SECRET_ACCESS_KEY, AWS_SESSION_TOKEN and AWS_REGION with the platform's
// own keys (and Vercel won't let you set those names), so the AWS_* values Neon
// writes to .env.local are only used as a fallback on a developer's machine.

export type StorageConfig = { endpoint: string; region: string; accessKeyId: string; secretAccessKey: string };

const NAMES = {
  endpoint: "NEON_STORAGE_ENDPOINT",
  accessKeyId: "NEON_STORAGE_ACCESS_KEY_ID",
  secretAccessKey: "NEON_STORAGE_SECRET_ACCESS_KEY",
} as const;

/** What `neon deploy` / `neon env pull` write locally. */
const LOCAL_NAMES = {
  endpoint: "AWS_ENDPOINT_URL_S3",
  accessKeyId: "AWS_ACCESS_KEY_ID",
  secretAccessKey: "AWS_SECRET_ACCESS_KEY",
} as const;

type Env = Record<string, string | undefined>;

/** Error messages name the missing variables, never a value. */
export function storageConfig(env: Env = process.env): StorageConfig {
  const onAws = Boolean(env.VERCEL || env.AWS_LAMBDA_FUNCTION_NAME);
  const read = (field: keyof typeof NAMES) => env[NAMES[field]] || (onAws ? undefined : env[LOCAL_NAMES[field]]) || undefined;

  const endpoint = read("endpoint");
  const accessKeyId = read("accessKeyId");
  const secretAccessKey = read("secretAccessKey");
  const missing = (Object.keys(NAMES) as (keyof typeof NAMES)[]).filter((f) => !read(f)).map((f) => NAMES[f]);
  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error(`Object storage is not configured: set ${missing.join(", ")}`);
  }

  // Neon doesn't route by region, but the request signature needs one: take it
  // from the endpoint (…storage.c-5.ap-southeast-1.aws.neon.tech) unless given.
  const fromEndpoint = /\.([a-z]{2}-[a-z]+-\d)\.aws\.neon\.tech/.exec(endpoint)?.[1];
  const region = env.NEON_STORAGE_REGION || fromEndpoint || (onAws ? undefined : env.AWS_REGION) || "us-east-1";
  return { endpoint, region, accessKeyId, secretAccessKey };
}
