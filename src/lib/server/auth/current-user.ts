import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { findSessionUser, SESSION_TTL_DAYS, type SessionUser } from "./sessions";

// `__Host-` cookies must be Secure, path=/ and host-only, so they cannot be set
// by a subdomain or over plain HTTP. Local dev runs on http, so it uses a plain name.
const IS_PROD = process.env.NODE_ENV === "production";
export const SESSION_COOKIE = IS_PROD ? "__Host-santa_session" : "santa_session";

export async function setSessionCookie(token: string): Promise<void> {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 24 * 60 * 60,
  });
}

export async function readSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(SESSION_COOKIE)?.value;
}

export async function clearSessionCookie(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}

/** The signed-in user for this request (deduplicated per request), or null. */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  return findSessionUser(await readSessionToken());
});

/** Any signed-in account, including pending ones and those that must change password. */
export async function requireSignedIn(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

/** An approved account that has finished any forced password change. */
export async function requireMember(): Promise<SessionUser> {
  const user = await requireSignedIn();
  if (user.mustChangePassword) redirect("/change-password");
  if (user.status !== "active") redirect("/pending");
  return user;
}

export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireMember();
  if (user.role !== "admin") redirect("/");
  return user;
}

/** Client IP for rate limiting. Vercel sets x-real-ip / x-forwarded-for itself. */
export async function clientIp(): Promise<string> {
  const h = await headers();
  return h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
}
