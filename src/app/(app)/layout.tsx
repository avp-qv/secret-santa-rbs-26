import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { requireMember } from "@/lib/server/auth/current-user";
import { getAnnouncement } from "@/lib/server/event";
import { unreadCount } from "@/lib/server/messages";

// Layout gating is for navigation only; every page and action re-checks access.
export default async function AppLayout({ children }: { children: ReactNode }) {
  const user = await requireMember();
  const [announcement, unread] = await Promise.all([getAnnouncement(user), unreadCount(user)]);
  return (
    <>
      <SiteHeader name={user.displayName} isAdmin={user.role === "admin"} unread={unread} announcement={announcement} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-3 pt-6 pb-16 sm:px-5 sm:pt-8">{children}</main>
      <footer className="pb-6 text-center text-xs text-muted">
        Made with care for the RBS team · Your pairing stays a secret
      </footer>
    </>
  );
}
