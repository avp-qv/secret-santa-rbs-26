import "server-only";
import { z } from "zod";
import { db } from "../db";
import { UserError } from "../errors";
import { checkNewPassword, dummyPasswordHash, hashPassword, PASSWORD_MAX, verifyPassword } from "../password";
import { hitRateLimit, RATE_LIMITS } from "../rate-limit";
import { singleLine } from "../text";
import { createSession, revokeAllSessions, type SessionUser } from "./sessions";

const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(USERNAME_RE, "Username: 3-32 characters, letters, numbers, dot, dash or underscore, starting with a letter or number.");

export const displayNameSchema = z
  .string()
  .transform(singleLine)
  .pipe(z.string().min(1, "Please enter your name.").max(60, "Name must be at most 60 characters."));

const signupSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  password: z.string().max(PASSWORD_MAX),
  isRemote: z.boolean(),
});

function tooMany(retryAfterSeconds: number): UserError {
  const minutes = Math.ceil(retryAfterSeconds / 60);
  return new UserError(`Too many attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
}

function firstIssue(err: z.ZodError): string {
  return err.issues[0]?.message ?? "Invalid input.";
}

export async function signUp(
  input: { username: unknown; displayName: unknown; password: unknown; isRemote: unknown },
  ctx: { ip: string },
): Promise<{ token: string; status: "pending" | "active" }> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) throw new UserError(firstIssue(parsed.error));
  const { username, displayName, password, isRemote } = parsed.data;

  const passwordProblem = checkNewPassword(password, username);
  if (passwordProblem) throw new UserError(passwordProblem);

  const ipLimit = await hitRateLimit(RATE_LIMITS.signupPerIp, ctx.ip);
  if (!ipLimit.allowed) throw tooMany(ipLimit.retryAfterSeconds);

  const [settings] = await db()<{ state: string; signup_requires_approval: boolean }[]>`
    SELECT state, signup_requires_approval FROM event_settings`;
  if (settings.state !== "registration_open") {
    throw new UserError("Registration is closed. Please contact an admin.");
  }

  const status = settings.signup_requires_approval ? "pending" : "active";
  const passwordHash = await hashPassword(password);
  try {
    return await db().begin(async (tx) => {
      const [user] = await tx<{ id: string }[]>`
        INSERT INTO users (username, display_name, password_hash, status, is_remote)
        VALUES (${username}, ${displayName}, ${passwordHash}, ${status}, ${isRemote})
        RETURNING id`;
      return { token: await createSession(user.id, tx), status };
    });
  } catch (err) {
    if ((err as { code?: string }).code === "23505") throw new UserError("That username is taken.");
    throw err;
  }
}

const LOGIN_FAILED = "Incorrect username or password.";

export async function logIn(input: { username: unknown; password: unknown }, ctx: { ip: string }): Promise<{ token: string }> {
  const username = usernameSchema.safeParse(input.username);
  const password = typeof input.password === "string" ? input.password : "";
  if (!username.success || password.length === 0 || password.length > PASSWORD_MAX) {
    throw new UserError(LOGIN_FAILED);
  }

  for (const [rule, subject] of [
    [RATE_LIMITS.loginPerIp, ctx.ip],
    [RATE_LIMITS.loginPerUsername, username.data],
  ] as const) {
    const r = await hitRateLimit(rule, subject);
    if (!r.allowed) throw tooMany(r.retryAfterSeconds);
  }

  const [user] = await db()<{ id: string; password_hash: string; status: string }[]>`
    SELECT id, password_hash, status FROM users WHERE username = ${username.data}`;
  const ok = await verifyPassword(password, user?.password_hash ?? (await dummyPasswordHash()));
  if (!user || !ok) throw new UserError(LOGIN_FAILED);
  if (user.status === "disabled") throw new UserError("This account is disabled. Please contact an admin.");

  await db()`DELETE FROM sessions WHERE user_id = ${user.id} AND expires_at <= now()`;
  return { token: await createSession(user.id) };
}

/**
 * Changes the caller's password. All of their sessions are revoked (including
 * other devices) and a fresh session token is returned for this device.
 */
export async function changePassword(
  user: SessionUser,
  input: { currentPassword: unknown; newPassword: unknown },
): Promise<{ token: string }> {
  const current = typeof input.currentPassword === "string" ? input.currentPassword : "";
  const next = typeof input.newPassword === "string" ? input.newPassword : "";

  const limit = await hitRateLimit(RATE_LIMITS.passwordChangePerUser, user.id);
  if (!limit.allowed) throw tooMany(limit.retryAfterSeconds);

  const [row] = await db()<{ password_hash: string }[]>`SELECT password_hash FROM users WHERE id = ${user.id}`;
  if (!row || !(await verifyPassword(current, row.password_hash))) {
    throw new UserError("Your current password is incorrect.");
  }
  const problem = checkNewPassword(next, user.username);
  if (problem) throw new UserError(problem);
  if (next === current) throw new UserError("Choose a password different from the current one.");

  const passwordHash = await hashPassword(next);
  return db().begin(async (tx) => {
    await tx`
      UPDATE users SET password_hash = ${passwordHash}, must_change_password = false
      WHERE id = ${user.id}`;
    await revokeAllSessions(user.id, tx);
    return { token: await createSession(user.id, tx) };
  });
}
