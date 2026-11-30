import "server-only";

/**
 * An error whose message is safe to show the user. Anything else that escapes
 * a server action is replaced by a generic message (see `runAction`).
 */
export class UserError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserError";
  }
}

/**
 * Logs an unexpected error without its message or details: Postgres and other
 * library errors can echo input values (ids, names, text) in their messages.
 */
export function logUnexpected(where: string, err: unknown): string {
  const ref = Math.random().toString(36).slice(2, 10);
  const name = err instanceof Error ? err.name : typeof err;
  const code = (err as { code?: unknown })?.code;
  console.error(`[${ref}] unexpected error in ${where}: ${name}${typeof code === "string" ? ` (${code})` : ""}`);
  return ref;
}
