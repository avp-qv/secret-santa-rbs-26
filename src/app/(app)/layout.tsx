import { Suspense, type ReactNode } from "react";
import { NavigationOverlay } from "@/components/festive/navigation-overlay";
import { SantaLoader } from "@/components/festive/santa-loader";
import { SiteHeader, SiteHeaderFallback } from "@/components/site-header";
import { requireMember } from "@/lib/server/auth/current-user";
import { getAnnouncement } from "@/lib/server/event";
import { unreadCount } from "@/lib/server/messages";

// Layout gating is for navigation only; every page and action re-checks access.
// The layout itself awaits nothing: the header and the page stream in behind
// Suspense boundaries, so a first visit shows the shell and the little Santa
// at once even when the database is slow to wake. Later link clicks keep the
// current page (blurred, see <NavigationOverlay>) until the next one is ready.
export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Suspense fallback={<SiteHeaderFallback />}>
        <AppHeader />
      </Suspense>
      <main className="mx-auto w-full max-w-6xl flex-1 px-3 pt-6 pb-16 sm:px-5 sm:pt-8">
        <Suspense fallback={<SantaLoader />}>{children}</Suspense>
      </main>
      <footer className="pb-6 text-center text-xs text-muted">
        Made with care for the RBS team · Your pairing stays a secret
      </footer>
      <Suspense>
        <NavigationOverlay />
      </Suspense>
    </>
  );
}

async function AppHeader() {
  const user = await requireMember();
  const [announcement, unread] = await Promise.all([getAnnouncement(user), unreadCount(user)]);
  return <SiteHeader name={user.displayName} isAdmin={user.role === "admin"} unread={unread} announcement={announcement} />;
}
