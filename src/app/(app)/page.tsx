import Link from "next/link";
import { ArrowRight, CalendarClock, Check, ChevronRight, Gift, MessagesSquare, PartyPopper, Sparkles, UtensilsCrossed, Users, Wallet, type LucideIcon } from "lucide-react";
import { CountdownTiles } from "@/components/countdown";
import { ChristmasTree } from "@/components/festive/christmas-tree";
import { Snowfall } from "@/components/festive/effects";
import { Page } from "@/components/page";
import { LinkButton, Surface } from "@/components/ui";
import { formatDateTimeIST, formatInr } from "@/lib/format";
import { requireMember } from "@/lib/server/auth/current-user";
import { getSpinStatus } from "@/lib/server/draw/mission";
import { getEventOverview, type EventState } from "@/lib/server/event";
import { getNotices, sentCount, unreadCount } from "@/lib/server/messages";
import { getPoll } from "@/lib/server/polls";
import { listMyItems } from "@/lib/server/wishlist";

export const metadata = { title: "RBS Secret Santa 2026" };

type Step = { done: boolean; label: string; detail: string; href: string; icon: LucideIcon; locked?: boolean; badge?: number };

const STATE_LINE: Record<EventState, string> = {
  registration_open: "The sleigh is being packed. Add a few wishlist ideas so your Santa knows what you'd love.",
  registration_closed: "Registration is closed. The elves are about to draw names!",
  generated: "Names have been drawn. Spin the wheel to find out who you're Secret Santa for.",
  locked: "Gift exchange season! Time to find something wonderful.",
  revealed: "The Big Reveal is here. Thank you for playing!",
};

export default async function HomePage() {
  const user = await requireMember();
  const [event, items, unread, sent, notices, dinner, activity, spin] = await Promise.all([
    getEventOverview(user),
    listMyItems(user),
    unreadCount(user),
    sentCount(user),
    getNotices(user),
    getPoll("dinner", user),
    getPoll("activity", user),
    getSpinStatus(user),
  ]);
  const serverNow = event.serverNow.toISOString();
  const firstName = user.displayName.split(" ")[0];

  // Dated milestones in date order, then the ones still to be announced.
  const milestones = [
    { label: "Registration closes", at: event.dates.registrationClosesAt },
    { label: "Names drawn", at: event.dates.generationAt },
    { label: "Gift exchange", at: event.dates.exchangeAt },
    { label: "Team dinner", at: event.dates.dinnerAt },
    { label: "Big Reveal", at: event.dates.revealAt },
  ].sort((a, b) => (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity));
  const nextUp = milestones.find((m) => m.at && m.at > event.serverNow);

  const drawn = spin !== "not_drawn";
  const primary =
    spin === "ready" || spin === "changed"
      ? { href: "/mission", label: "Spin the wheel" }
      : spin === "spun"
        ? { href: "/mission", label: "See my mission" }
        : { href: "/wishlist", label: items.length ? "Update my wishlist" : "Start my wishlist" };

  const steps: Step[] = [
    { done: items.length > 0, label: "Make your wishes", detail: items.length ? `${items.length} wish${items.length === 1 ? "" : "es"} added` : "Help your Santa choose", href: "/wishlist", icon: Gift },
    {
      done: spin === "spun",
      label: "Spin the wheel",
      detail: !drawn ? "Opens once names are drawn" : spin === "not_in_draw" ? "You're not in this draw" : spin === "spun" ? "You know your Child" : spin === "changed" ? "Your assignment changed. Spin again!" : "Ready when you are",
      href: "/mission",
      icon: Sparkles,
      locked: !drawn || spin === "not_in_draw",
    },
    {
      done: sent > 0,
      label: "Message your Santa",
      detail:
        unread > 0
          ? `${unread} new message${unread === 1 ? "" : "s"} from your Child`
          : sent > 0
            ? `${sent} message${sent === 1 ? "" : "s"} sent anonymously`
            : "Drop an anonymous hint (optional)",
      href: "/messages",
      icon: MessagesSquare,
      locked: !drawn,
      badge: unread,
    },
    ...(dinner.status !== "not_started"
      ? [{ done: dinner.myVote !== null, label: "Vote for the team dinner", detail: dinner.status === "open" ? (dinner.myVote ? "Voted, you can still change it" : "Voting is open") : "Voting has closed", href: "/dinner", icon: UtensilsCrossed }]
      : []),
    ...(activity.status !== "not_started"
      ? [{ done: activity.myVote !== null, label: "Vote for a team activity", detail: activity.status === "open" ? (activity.myVote ? "Voted, you can still change it" : "Voting is open") : "Voting has closed", href: "/dinner#activities", icon: PartyPopper }]
      : []),
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <Page>
      {notices.length > 0 && (
        <Link href="/messages" className="rise block rounded-2xl border border-santa/30 bg-santa/5 px-4 py-3 font-semibold text-santa transition duration-200 hover:bg-santa/10">
          You have a note from the admins about a message you sent. Tap to read it.
        </Link>
      )}

      {/* Hero */}
      <section className="rise relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-pine-deep via-pine to-pine-light px-6 py-8 text-cream shadow-[var(--shadow-lift)] sm:px-10 sm:py-10">
        <Snowfall count={40} />
        <div aria-hidden className="absolute -right-24 -bottom-24 -z-10 size-[28rem] rounded-full bg-gold/20 blur-3xl" />
        <div className="grid items-center gap-8 md:grid-cols-[1.2fr_1fr]">
          <div className="space-y-5">
            <p className="text-xs font-bold tracking-[0.25em] text-gold uppercase">Season&apos;s greetings</p>
            <h1 className="font-script text-6xl leading-[0.9] sm:text-7xl">Hi {firstName}!</h1>
            <p className="max-w-md text-lg text-cream/85">{STATE_LINE[event.state]}</p>
            <div className="flex flex-wrap gap-3">
              <LinkButton href={primary.href} size="lg">
                {primary.label}
                <ChevronRight className="size-5" aria-hidden />
              </LinkButton>
              <LinkButton href="/wishlists" size="lg" variant="glass">
                Browse wishlists
              </LinkButton>
            </div>
            {nextUp?.at && (
              <div className="space-y-2 pt-2">
                <p className="flex items-center gap-2 text-sm font-semibold text-cream/80">
                  <CalendarClock className="size-4 text-gold" aria-hidden /> {nextUp.label} · {formatDateTimeIST(nextUp.at)}
                </p>
                <CountdownTiles target={nextUp.at.toISOString()} serverNow={serverNow} />
              </div>
            )}
          </div>
          <div className="relative mx-auto w-full max-w-[210px] sm:max-w-[300px]">
            <div aria-hidden className="absolute inset-x-6 top-10 bottom-10 -z-10 rounded-full bg-gold/25 blur-2xl" />
            <ChristmasTree />
            <p className="text-center text-xs text-cream/60">Psst: tap the star, the baubles and the presents</p>
          </div>
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[1.4fr_1fr]">
        {/* Checklist */}
        <Surface className="rise" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-script text-3xl text-pine">Your checklist</h2>
            <span className="text-sm font-semibold text-muted">
              {doneCount} of {steps.length} done
            </span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-gold/20" aria-hidden>
            <div
              className="h-full origin-left rounded-full bg-gradient-to-r from-santa to-gold transition-transform duration-700 ease-out-soft"
              style={{ transform: `scaleX(${doneCount / steps.length})` }}
            />
          </div>
          <ul className="mt-4 space-y-2">
            {steps.map((s, i) => {
              const Icon = s.icon;
              const body = (
                <>
                  <span
                    className={`inline-flex size-10 shrink-0 items-center justify-center rounded-xl transition duration-300 ${
                      s.done ? "bg-pine text-cream" : s.locked ? "bg-muted/10 text-muted" : "bg-santa/10 text-santa"
                    }`}
                  >
                    {s.done ? <Check className="size-5" aria-hidden /> : <Icon className="size-5" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={`block font-bold ${s.done ? "text-muted line-through decoration-gold/70" : ""}`}>{s.label}</span>
                    <span className="block text-sm text-muted">{s.detail}</span>
                  </span>
                  {s.badge ? (
                    <span className="rounded-full bg-berry px-2 py-0.5 text-xs font-bold text-white">{s.badge} new</span>
                  ) : (
                    !s.locked && <ChevronRight className="size-5 text-muted transition duration-200 group-hover:translate-x-0.5 group-hover:text-santa" aria-hidden />
                  )}
                </>
              );
              return (
                <li key={s.label} className="rise" style={{ "--i": i + 2 } as React.CSSProperties}>
                  {s.locked ? (
                    <div className="flex items-center gap-3 rounded-2xl px-3 py-2.5 opacity-70">{body}</div>
                  ) : (
                    <Link href={s.href} className="group flex items-center gap-3 rounded-2xl px-3 py-2.5 transition duration-200 ease-out-soft hover:bg-cream">
                      {body}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </Surface>

        {/* Timeline */}
        {/* The whole card opens the full timeline (a stretched link on the heading). */}
        <Surface
          className="rise group relative transition duration-300 ease-out-soft hover:-translate-y-1 hover:shadow-[var(--shadow-lift)]"
          style={{ "--i": 2 } as React.CSSProperties}
        >
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-script text-3xl text-pine">
              <Link href="/timeline" className="after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none focus-visible:after:ring-4 focus-visible:after:ring-gold/50">
                Timeline
              </Link>
            </h2>
            <span className="inline-flex items-center gap-1 text-sm font-bold text-santa">
              See the story <ArrowRight className="size-4 transition duration-200 group-hover:translate-x-1" aria-hidden />
            </span>
          </div>
          <ol className="relative mt-4 space-y-4 border-l-2 border-dashed border-gold/50 pl-5">
            {milestones.map((m) => {
              const past = m.at !== null && m.at <= event.serverNow;
              const isNext = m === nextUp;
              return (
                <li key={m.label} className="relative">
                  <span
                    aria-hidden
                    className={`absolute top-1 -left-[27px] size-3 rounded-full ring-4 ring-paper ${past ? "bg-pine" : isNext ? "bg-santa" : "bg-gold/60"}`}
                  />
                  <p className={`font-bold ${isNext ? "text-santa" : past ? "text-muted" : ""}`}>
                    {m.label}
                    {isNext && <span className="ml-2 text-xs font-bold tracking-wide uppercase">next</span>}
                  </p>
                  <p className="text-sm text-muted">{m.at ? formatDateTimeIST(m.at) : "Date to be announced"}</p>
                </li>
              );
            })}
          </ol>
          <div className="mt-5 flex flex-wrap gap-x-5 gap-y-2 border-t border-gold/25 pt-4 text-sm text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Users className="size-4 text-pine" aria-hidden /> {event.participantCount} taking part
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Wallet className="size-4 text-pine" aria-hidden /> {event.budgetInr !== null ? `Budget about ${formatInr(event.budgetInr)}` : "Budget to be announced"}
            </span>
          </div>
        </Surface>
      </div>
    </Page>
  );
}
