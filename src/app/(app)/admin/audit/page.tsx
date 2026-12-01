import Link from "next/link";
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
      className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm ${active ? "border-pine bg-pine text-white" : "border-gold/50 bg-paper hover:bg-cream"}`}
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-script text-5xl leading-none text-pine">Audit log</h1>
        <p className="text-muted">
          Every admin action, newest first. It can&apos;t be edited or deleted, and it never contains a pairing, a
          password or a message.
        </p>
      </div>
      <nav aria-label="Filter" className="flex flex-wrap gap-2">
        {chip("/admin/audit", "All", !category)}
        {AUDIT_CATEGORIES.map((c) => chip(`/admin/audit?type=${c}`, CATEGORY_LABEL[c], category === c))}
      </nav>
      {entries.length === 0 ? (
        <p className="text-muted">Nothing recorded yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gold/40 bg-paper">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-gold/30 text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">When</th>
                <th className="px-3 py-2 font-medium">Who</th>
                <th className="px-3 py-2 font-medium">Action</th>
                <th className="px-3 py-2 font-medium">About</th>
                <th className="px-3 py-2 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gold/20">
              {entries.map((e) => (
                <tr key={e.id} className={e.action.startsWith("break_glass.") ? "bg-santa/5" : ""}>
                  <td className="px-3 py-2 whitespace-nowrap">{formatDateTimeIST(e.createdAt)}</td>
                  <td className="px-3 py-2">{e.actor ?? "—"}</td>
                  <td className="px-3 py-2 font-mono text-xs">{e.action}</td>
                  <td className="px-3 py-2">{e.target ?? ""}</td>
                  <td className="px-3 py-2">
                    {e.reason && <span className="block">“{e.reason}”</span>}
                    <span className="text-muted">{formatMetadata(e.metadata)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
