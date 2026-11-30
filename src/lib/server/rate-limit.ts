import "server-only";
import { rateLimitBucket } from "./crypto";
import { db } from "./db";

export type RateLimitRule = { name: string; limit: number; windowSeconds: number };

export const RATE_LIMITS = {
  loginPerUsername: { name: "login:user", limit: 10, windowSeconds: 15 * 60 },
  loginPerIp: { name: "login:ip", limit: 50, windowSeconds: 15 * 60 },
  signupPerIp: { name: "signup:ip", limit: 10, windowSeconds: 60 * 60 },
  passwordChangePerUser: { name: "password:user", limit: 10, windowSeconds: 15 * 60 },
  spinPerUser: { name: "spin:user", limit: 30, windowSeconds: 60 },
  messagePerHour: { name: "message:user:h", limit: 10, windowSeconds: 60 * 60 },
  messagePerDay: { name: "message:user:d", limit: 30, windowSeconds: 24 * 60 * 60 },
  reportPerHour: { name: "report:user:h", limit: 10, windowSeconds: 60 * 60 },
  votePerHour: { name: "vote:user:h", limit: 30, windowSeconds: 60 * 60 },
  activityVotePerHour: { name: "activity-vote:user:h", limit: 30, windowSeconds: 60 * 60 },
  breakGlassPerDay: { name: "break-glass:user:d", limit: 10, windowSeconds: 24 * 60 * 60 },
} satisfies Record<string, RateLimitRule>;

/**
 * Fixed-window counter in Postgres (works across serverless instances).
 * Counts the attempt and reports whether it is within the limit.
 */
export async function hitRateLimit(rule: RateLimitRule, subject: string): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  const bucket = rateLimitBucket(rule.name, subject);
  const [row] = await db()<{ count: number; retry_after: number }[]>`
    INSERT INTO rate_limits (bucket, window_start, count)
    VALUES (${bucket}, date_bin(make_interval(secs => ${rule.windowSeconds}), now(), 'epoch'), 1)
    ON CONFLICT (bucket, window_start) DO UPDATE SET count = rate_limits.count + 1
    RETURNING count,
      ceil(extract(epoch FROM window_start + make_interval(secs => ${rule.windowSeconds}) - now()))::int AS retry_after`;

  // Opportunistic cleanup of expired windows (about 1 in 50 calls).
  if (Math.random() < 0.02) {
    await db()`DELETE FROM rate_limits WHERE window_start < now() - interval '1 day'`;
  }

  return { allowed: row.count <= rule.limit, retryAfterSeconds: Math.max(1, row.retry_after) };
}
