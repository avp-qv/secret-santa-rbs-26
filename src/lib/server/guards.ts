import "server-only";
import type { SessionUser } from "./auth/sessions";
import { UserError } from "./errors";

// Every data-layer function re-checks access itself; page and layout
// redirects are only for navigation.

/** An approved account that has finished any forced password change. */
export function assertMember(user: SessionUser): void {
  if (user.status !== "active" || user.mustChangePassword) {
    throw new UserError("Your account can't do that yet.");
  }
}

export function assertAdmin(user: SessionUser): void {
  if (user.role !== "admin" || user.status !== "active" || user.mustChangePassword) {
    throw new UserError("Only admins can do that.");
  }
}
