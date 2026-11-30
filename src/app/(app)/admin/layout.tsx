import Link from "next/link";
import type { ReactNode } from "react";
import { Siren } from "lucide-react";
import { getAdminNotices } from "@/lib/server/admin/break-glass";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { AdminNav } from "./admin-nav";
import { dismissNoticesAction } from "./emergency/actions";

// Navigation only: every admin page and action calls requireAdmin itself.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const admin = await requireAdmin();
  const notices = await getAdminNotices(admin);
  return (
    <div className="space-y-6">
      <AdminNav />
      {notices.length > 0 && (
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
            <button type="submit" className="min-h-9 cursor-pointer rounded-xl border border-muted/30 bg-paper px-3 font-bold transition hover:bg-cream">
              Mark as seen
            </button>
          </form>
        </div>
      )}
      {children}
    </div>
  );
}
