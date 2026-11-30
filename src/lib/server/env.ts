import "server-only";
import { z } from "zod";

const base64Key32 = z
  .string()
  .refine((v) => Buffer.from(v, "base64").length === 32, "must be 32 bytes, base64-encoded");

const schema = z.object({
  DATABASE_URL: z.string().startsWith("postgres"),
  SANTA_MASTER_KEY: base64Key32,
  SANTA_KEY_VERSION: z.coerce.number().int().positive().default(1),
});

export type ServerEnv = z.infer<typeof schema>;

let cached: ServerEnv | undefined;

/** Validated server env. Error messages name the variable, never its value. */
export function serverEnv(): ServerEnv {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(`Invalid or missing server environment variables: ${names}`);
  }
  cached = parsed.data;
  return cached;
}
