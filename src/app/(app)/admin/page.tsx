import Link from "next/link";
import { CircleCheck, Flag, Gift, Hourglass, LayoutDashboard, MessagesSquare, PartyPopper, Shuffle, Sparkles, Users, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { getAdminOverview } from "@/lib/server/admin/overview";
import { requireAdmin } from "@/lib/server/auth/current-user";
import type { EventState } from "@/lib/server/event";

export const metadata = { title: "Admin · RBS Secret Santa" };

const STATE_LABEL: Record<EventState, string> = {
  registration_open: "Registration open",
  registration_closed: "Registration closed",
  generated: "Names drawn",
  locked: "Locked (gift exchange)",
  revealed: "Revealed",
};

type Tile = { label: string; value: string; href: string; icon: LucideIcon; attention?: boolean };

export default async function AdminOverviewPage() {
  const admin = await requireAdmin();
  const o = await getAdminOverview(admin);

  const tiles: Tile[] = [
    { label: "Stage", value: STATE_LABEL[o.state], href: "/admin/draw", icon: Shuffle },
    { label: "Participants", value: String(o.drawn ? o.inDrawCount : o.activeCount), href: "/admin/people", icon: Users },
    { label: "Waiting for approval", value: String(o.pendingCount), href: "/admin/people", icon: Hourglass, attention: o.pendingCount > 0 },
    { label: "Wishlists started", value: `${o.wishlistsStarted} / ${o.activeCount}`, href: "/wishlists", icon: Gift },
    { label: "Names drawn", value: o.drawn ? "Yes" : "No", href: "/admin/draw", icon: CircleCheck },
    { label: "Have spun", value: o.drawn ? `${o.spunCount} / ${o.inDrawCount}` : "—", href: "/admin/draw", icon: Sparkles },
    { label: "Messages sent", value: String(o.messagesSent), href: "/admin/reports", icon: MessagesSquare },
    { label: "Open reports", value: String(o.openReports), href: "/admin/reports", icon: Flag, attention: o.openReports > 0 },
    { label: "Dinner votes", value: `${o.votesCast} / ${o.activeCount}`, href: "/admin/dinner", icon: UtensilsCrossed },
    { label: "Activity votes", value: `${o.activityVotesCast} / ${o.activeCount}`, href: "/admin/dinner#activities", icon: PartyPopper },
  ];

  return (
    <>
      <PageHeader icon={LayoutDashboard} title="Overview" subtitle="Counts only. Pairings aren't visible anywhere in the admin area." />
      <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((t, i) => {
          const Icon = t.icon;
          return (
            <Link
              key={t.label}
              href={t.href}
              className={`rise group flex items-center gap-4 rounded-3xl border bg-paper px-5 py-4 shadow-[var(--shadow-soft)] transition duration-300 ease-out-soft hover:-translate-y-1 hover:shadow-[var(--shadow-lift)] ${
                t.attention ? "border-santa/40" : "border-gold/35"
              }`}
              style={{ "--i": i } as React.CSSProperties}
            >
              <span className={`inline-flex size-11 shrink-0 items-center justify-center rounded-2xl ${t.attention ? "bg-santa text-white" : "bg-pine/10 text-pine"}`}>
                <Icon className="size-5" aria-hidden />
              </span>
              <span>
                <dt className="text-sm text-muted">{t.label}</dt>
                <dd className="text-xl font-bold">{t.value}</dd>
              </span>
            </Link>
          );
        })}
      </dl>
    </>
  );
}
