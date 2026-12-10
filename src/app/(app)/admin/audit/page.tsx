import Link from "next/link";
import { ScrollText } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/ui";
import { formatDateTimeIST } from "@/lib/format";
import { AUDIT_CATEGORIES, listAudit } from "@/lib/server/admin/audit-log";
import { requireAdmin } from "@/lib/server/auth/current-user";

export const metadata = { title: "Audit log · RBS Secret Santa" };

const CATEGORY_LABEL: Record<(typeof AUDIT_CATEGORIES)[number], string> = {
  break_glass: "Emergency access",
  draw: "Draw",
  registration: "Registration",
  user: "Accounts",
  admin: "Admin setup",
  message: "Moderation",
  hint: "Hint Board",
  wishlist: "Wishlists",
  dinner: "Dinner",
  activity: "Activities",
  settings: "Settings",
};

function formatMetadata(m: Record<string, unknown>): string {
  return Object.entries(m)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(" · ");
}

export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  const admin = await requireAdmin();
  const { type } = await searchParams;
  const category = typeof type === "string" ? type : undefined;
  const entries = await listAudit(admin, category);

  const chip = (href: string, label: string, active: boolean) => (
    <Link
      key={href}
      href={href}
      className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-bold transition duration-200 ease-out-soft active:scale-[0.97] ${active ? "border-pine bg-pine text-cream shadow-[var(--shadow-soft)]" : "border-gold/50 bg-paper hover:bg-cream"}`}
    >
      {label}
    </Link>
  );

  return (
    <>
      <PageHeader
        icon={ScrollText}
        title="Audit log"
        subtitle="Every admin action, newest first. It can't be edited or deleted, and it never contains a pairing, a password or a message."
      />
      <nav aria-label="Filter" className="rise flex flex-wrap gap-2" style={{ "--i": 1 } as React.CSSProperties}>
        {chip("/admin/audit", "All", !category)}
        {AUDIT_CATEGORIES.map((c) => chip(`/admin/audit?type=${c}`, CATEGORY_LABEL[c], category === c))}
      </nav>
      {entries.length === 0 ? (
        <EmptyState icon={ScrollText} title="Nothing recorded yet" />
      ) : (
        <div className="rise overflow-x-auto rounded-3xl border border-gold/35 bg-paper shadow-[var(--shadow-soft)]" style={{ "--i": 2 } as React.CSSProperties}>
          <table className="w-full text-left text-sm">
            <thead className="border-b border-gold/30 bg-cream/70 text-xs tracking-wide text-muted uppercase">
              <tr>
                <th className="px-4 py-3 font-bold">When</th>
                <th className="px-4 py-3 font-bold">Who</th>
                <th className="px-4 py-3 font-bold">Action</th>
                <th className="px-4 py-3 font-bold">About</th>
                <th className="px-4 py-3 font-bold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gold/20">
              {entries.map((e) => (
                <tr key={e.id} className={`transition-colors duration-200 hover:bg-cream/50 ${e.action.startsWith("break_glass.") ? "bg-santa/5" : ""}`}>
                  <td className="px-4 py-2.5 whitespace-nowrap">{formatDateTimeIST(e.createdAt)}</td>
                  <td className="px-4 py-2.5 font-semibold">{e.actor ?? "—"}</td>
                  <td className="px-4 py-2.5">
                    <code className="rounded-md bg-pine/5 px-1.5 py-0.5 font-mono text-xs text-pine">{e.action}</code>
                  </td>
                  <td className="px-4 py-2.5">{e.target ?? ""}</td>
                  <td className="px-4 py-2.5">
                    {e.reason && <span className="block">“{e.reason}”</span>}
                    <span className="text-muted">{formatMetadata(e.metadata)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
