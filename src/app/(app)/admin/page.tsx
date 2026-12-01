import Link from "next/link";
import {
  ArrowRight,
  CalendarClock,
  CircleCheck,
  Flag,
  Gift,
  Hourglass,
  KeyRound,
  LayoutDashboard,
  Megaphone,
  MessagesSquare,
  ScrollText,
  Sparkles,
  UserPlus,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { Snowfall } from "@/components/festive/effects";
import { LinkButton, PageHeader } from "@/components/ui";
import { getAdminOverview } from "@/lib/server/admin/overview";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { AdminCard, Meter, NEXT_STEP, STATE_LABEL, StageStepper, Stat } from "./admin-ui";

export const metadata = { title: "Admin · RBS Secret Santa" };

type Todo = { icon: LucideIcon; text: string; href: string; action: string; urgent?: boolean };

const QUICK_LINKS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/admin/people", label: "Create an account", icon: UserPlus },
  { href: "/admin/settings", label: "Event dates", icon: CalendarClock },
  { href: "/admin/settings", label: "Announcement", icon: Megaphone },
  { href: "/admin/people", label: "Reset a password", icon: KeyRound },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText },
];

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default async function AdminOverviewPage() {
  const admin = await requireAdmin();
  const o = await getAdminOverview(admin);
  const players = o.drawn ? o.inDrawCount : o.activeCount;
  const next = NEXT_STEP[o.state];

  // Things that need an admin, most urgent first.
  const todos: Todo[] = [
    ...(o.openReports > 0
      ? [{ icon: Flag, text: `${plural(o.openReports, "reported message", "reported messages")} to review`, href: "/admin/reports", action: "Review", urgent: true }]
      : []),
    ...(o.pendingCount > 0
      ? [{ icon: Hourglass, text: `${plural(o.pendingCount, "account is", "accounts are")} waiting for approval`, href: "/admin/people", action: "Approve", urgent: true }]
      : []),
    ...(o.drawn && o.spunCount < o.inDrawCount
      ? [{ icon: Sparkles, text: `${plural(o.inDrawCount - o.spunCount, "person hasn't", "people haven't")} spun the wheel yet`, href: "/admin/draw", action: "View" }]
      : []),
    ...(o.wishlistsStarted < o.activeCount
      ? [{ icon: Gift, text: `${plural(o.activeCount - o.wishlistsStarted, "person hasn't", "people haven't")} started a wishlist`, href: "/wishlists", action: "View" }]
      : []),
  ];

  return (
    <>
      <PageHeader icon={LayoutDashboard} title="Overview" subtitle="Counts only. Pairings aren't visible anywhere in the admin area." />

      {/* Where the event is, and what to do next */}
      <section
        className="rise relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-pine-deep via-pine to-pine-light p-6 text-cream shadow-[var(--shadow-lift)] sm:p-8"
        style={{ "--i": 1 } as React.CSSProperties}
      >
        <Snowfall count={18} />
        <div aria-hidden className="absolute -top-24 -right-16 -z-10 size-72 rounded-full bg-gold/20 blur-3xl" />
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div className="max-w-xl">
            <p className="text-xs font-bold tracking-[0.25em] text-gold uppercase">Current stage</p>
            <h2 className="mt-1 font-script text-5xl leading-none">{STATE_LABEL[o.state]}</h2>
            <p className="mt-3 text-cream/85">{next.text}</p>
          </div>
          {next.cta && (
            <LinkButton href={next.cta.href} variant="primary" size="lg">
              {next.cta.label} <ArrowRight className="size-5" aria-hidden />
            </LinkButton>
          )}
        </div>
        <div className="mt-7 rounded-2xl bg-white/5 px-3 py-4 ring-1 ring-white/10 sm:px-6">
          <StageStepper state={o.state} tone="dark" />
        </div>
      </section>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Needs attention */}
        <AdminCard icon={todos.length ? Hourglass : CircleCheck} title="Needs your attention" className="lg:col-span-2" style={{ "--i": 2 } as React.CSSProperties}>
          {todos.length === 0 ? (
            <p className="flex items-center gap-3 rounded-2xl bg-pine/5 px-4 py-4 font-semibold text-pine">
              <CircleCheck className="size-5 shrink-0" aria-hidden /> All clear. Nothing is waiting for you.
            </p>
          ) : (
            <ul className="space-y-2">
              {todos.map((t) => {
                const Icon = t.icon;
                return (
                  <li key={t.text}>
                    <Link
                      href={t.href}
                      className={`group flex min-h-14 items-center gap-3 rounded-2xl border px-4 py-2.5 transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:shadow-[var(--shadow-soft)] active:scale-[0.99] ${
                        t.urgent ? "border-santa/30 bg-santa/5" : "border-gold/30 bg-cream/60"
                      }`}
                    >
                      <span className={`inline-flex size-9 shrink-0 items-center justify-center rounded-xl ${t.urgent ? "bg-santa text-white" : "bg-gold/20 text-gold-ink"}`}>
                        <Icon className="size-4" aria-hidden />
                      </span>
                      <span className="mr-auto font-semibold">{t.text}</span>
                      <span className="inline-flex items-center gap-1 text-sm font-bold text-pine group-hover:text-santa">
                        {t.action} <ArrowRight className="size-4 transition duration-200 group-hover:translate-x-0.5" aria-hidden />
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </AdminCard>

        {/* People */}
        <AdminCard icon={Users} title="People" href="/admin/people" style={{ "--i": 3 } as React.CSSProperties}>
          <dl className="grid grid-cols-2 gap-3">
            <Stat label={o.drawn ? "In the draw" : "Taking part"} value={players} />
            <Stat label="Waiting" value={o.pendingCount} tone={o.pendingCount > 0 ? "santa" : "ink"} />
          </dl>
        </AdminCard>

        {/* Progress */}
        <AdminCard icon={Sparkles} title="Progress" href="/admin/draw" linkLabel="Draw" style={{ "--i": 4 } as React.CSSProperties}>
          <div className="space-y-4">
            <Meter label="Wishlists started" value={o.wishlistsStarted} total={o.activeCount} />
            {o.drawn ? (
              <Meter label="Have spun the wheel" value={o.spunCount} total={o.inDrawCount} i={1} />
            ) : (
              <p className="rounded-2xl bg-cream/70 px-4 py-3 text-sm text-muted">Spins show up here once names are drawn.</p>
            )}
          </div>
        </AdminCard>

        {/* Messages */}
        <AdminCard icon={MessagesSquare} title="Messages" href="/admin/reports" linkLabel="Reports" style={{ "--i": 5 } as React.CSSProperties}>
          <dl className="grid grid-cols-2 gap-3">
            <Stat label="Sent" value={o.messagesSent} />
            <Stat label="Open reports" value={o.openReports} tone={o.openReports > 0 ? "santa" : "ink"} />
          </dl>
        </AdminCard>

        {/* Votes */}
        <AdminCard icon={UtensilsCrossed} title="Dinner & activities" href="/admin/dinner" style={{ "--i": 6 } as React.CSSProperties}>
          <div className="space-y-4">
            <Meter label="Dinner votes" value={o.votesCast} total={o.activeCount} />
            <Meter label="Activity votes" value={o.activityVotesCast} total={o.activeCount} i={1} />
          </div>
        </AdminCard>
      </div>

      {/* Shortcuts */}
      <section className="rise" style={{ "--i": 7 } as React.CSSProperties}>
        <h2 className="mb-3 text-sm font-bold tracking-wider text-muted uppercase">Shortcuts</h2>
        <div className="flex flex-wrap gap-2">
          {QUICK_LINKS.map(({ href, label, icon: Icon }) => (
            <Link
              key={label}
              href={href}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-gold/35 bg-paper px-4 text-sm font-bold shadow-[var(--shadow-soft)] transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:border-pine/40 hover:text-pine active:scale-[0.97]"
            >
              <Icon className="size-4 text-pine" aria-hidden /> {label}
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
