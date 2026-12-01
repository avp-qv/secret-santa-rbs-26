import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { Siren } from "lucide-react";
import { SantaLoader } from "@/components/festive/santa-loader";
import { getAdminNotices } from "@/lib/server/admin/break-glass";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { AdminNav } from "./admin-nav";
import { dismissNoticesAction } from "./emergency/actions";

// Navigation only: every admin page and action calls requireAdmin itself.
// Nothing here is awaited, so the admin sub-nav and the loading screen show at once.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    // minmax(0, …) keeps the scrollable pill row on phones from widening the page.
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] lg:gap-8">
      <AdminNav />
      <div className="min-w-0 space-y-6">
        <Suspense>
          <AdminNotices />
        </Suspense>
        <Suspense fallback={<SantaLoader label="Fetching the North Pole files" />}>{children}</Suspense>
      </div>
    </div>
  );
}

async function AdminNotices() {
  const admin = await requireAdmin();
  const notices = await getAdminNotices(admin);
  if (notices.length === 0) return null;
  return (
    <div className="rise flex flex-wrap items-center gap-3 rounded-2xl border border-santa/40 bg-santa/5 p-4 text-sm">
      <Siren className="size-5 shrink-0 text-santa" aria-hidden />
      <p className="mr-auto">
        Emergency access was requested or used {notices.length} time{notices.length === 1 ? "" : "s"} by another admin.{" "}
        <Link href="/admin/emergency" className="font-bold underline">
          Review requests
        </Link>{" "}
        ·{" "}
        <Link href="/admin/audit?type=break_glass" className="font-bold underline">
          see the audit log
        </Link>
      </p>
      <form action={dismissNoticesAction}>
        <button type="submit" className="min-h-11 cursor-pointer rounded-xl border border-muted/30 bg-paper px-3 font-bold transition hover:bg-cream">
          Mark as seen
        </button>
      </form>
    </div>
  );
}
