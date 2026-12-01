import "./timeline.css";
import Link from "next/link";
import {
  ArrowLeft,
  BookHeart,
  CalendarClock,
  Check,
  Disc3,
  Gift,
  Hourglass,
  PartyPopper,
  ScrollText,
  Snowflake,
  Sparkles,
  Star,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react";
import { Countdown, CountdownTiles } from "@/components/countdown";
import { Snowfall, TreeLogo } from "@/components/festive/effects";
import { Page } from "@/components/page";
import { LinkButton, PageHeader } from "@/components/ui";
import { formatDateTimeIST } from "@/lib/format";
import { requireMember } from "@/lib/server/auth/current-user";
import { getEventInfo, getEventOverview } from "@/lib/server/event";
import { SceneArt, type SceneKind } from "./scenes";
import { ScrollStory } from "./scroll-story";

export const metadata = { title: "Timeline · RBS Secret Santa" };

const SCENES: Record<SceneKind, { label: string; short: string; icon: LucideIcon; blurb: string }> = {
  wishlist: { label: "Wishlists open", short: "Wishlists", icon: ScrollText, blurb: "Write your letter to Santa. A few ideas help your Santa pick something you'll love." },
  registration: { label: "Registration closes", short: "Sign-ups close", icon: BookHeart, blurb: "The wish book closes. Everyone with an approved account is in the draw." },
  draw: { label: "Names drawn", short: "Draw", icon: Disc3, blurb: "The elves draw names. Spin the wheel to find out who you're Secret Santa for." },
  exchange: { label: "Gift exchange", short: "Gifts", icon: Gift, blurb: "Presents go under the tree. Keep a straight face!" },
  dinner: { label: "Team dinner", short: "Dinner", icon: UtensilsCrossed, blurb: "Good food, good company and the whole RBS team around one table." },
  reveal: { label: "Big Reveal", short: "Reveal", icon: PartyPopper, blurb: "The curtain lifts and everyone finds out who their Secret Santa was." },
};

type Status = "past" | "next" | "upcoming" | "tba";

const LAMPS = 16;
const LAMP_COLORS = ["#e0434a", "#f2c14e", "#4fb286", "#f7f3e8", "#6aa6e8"];

// Faint stars and flakes behind the story; each drifts at its own speed (--s) as the rope fills.
const DRIFT: { icon: LucideIcon; top: string; left: string; size: string; s: number; tone: string }[] = [
  { icon: Snowflake, top: "4%", left: "6%", size: "size-10", s: 0.18, tone: "text-pine/10" },
  { icon: Star, top: "12%", left: "88%", size: "size-8", s: 0.3, tone: "text-gold/25" },
  { icon: Sparkles, top: "26%", left: "48%", size: "size-6", s: 0.12, tone: "text-gold/25" },
  { icon: Snowflake, top: "34%", left: "92%", size: "size-12", s: 0.22, tone: "text-pine/10" },
  { icon: Star, top: "46%", left: "3%", size: "size-7", s: 0.28, tone: "text-gold/20" },
  { icon: Snowflake, top: "58%", left: "52%", size: "size-9", s: 0.16, tone: "text-pine/10" },
  { icon: Sparkles, top: "66%", left: "90%", size: "size-8", s: 0.24, tone: "text-gold/25" },
  { icon: Star, top: "76%", left: "10%", size: "size-6", s: 0.14, tone: "text-gold/20" },
];

function StatusChip({ status, at, serverNow }: { status: Status; at: Date | null; serverNow: string }) {
  const base = "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tracking-wide uppercase";
  if (status === "past")
    return (
      <span className={`${base} bg-pine text-cream`}>
        <Check className="size-3.5" aria-hidden /> Done
      </span>
    );
  if (status === "next")
    return (
      <span className={`${base} bg-santa text-white`}>
        <Hourglass className="size-3.5" aria-hidden /> Next up · <Countdown target={at!.toISOString()} serverNow={serverNow} />
      </span>
    );
  if (status === "upcoming") return <span className={`${base} bg-gold/20 text-gold-ink`}>Coming up</span>;
  return <span className={`${base} bg-muted/10 text-muted`}>Date to be announced</span>;
}

export default async function TimelinePage() {
  const user = await requireMember();
  const [event, info] = await Promise.all([getEventOverview(user), getEventInfo(user)]);
  const serverNow = event.serverNow.toISOString();
  // The overview has no wishlist-opening date; the Rules page's dated timeline does.
  const wishlistOpensAt = info.timeline.find((t) => t.label === SCENES.wishlist.label)?.at ?? null;

  // Dated milestones in date order, then the ones still to be announced.
  const milestones = (
    [
      ...(wishlistOpensAt ? [["wishlist", wishlistOpensAt] as const] : []),
      ["registration", event.dates.registrationClosesAt],
      ["draw", event.dates.generationAt],
      ["exchange", event.dates.exchangeAt],
      ["dinner", event.dates.dinnerAt],
      ["reveal", event.dates.revealAt],
    ] as [SceneKind, Date | null][]
  )
    .map(([kind, at]) => ({ kind, at }))
    .sort((a, b) => (a.at?.getTime() ?? Infinity) - (b.at?.getTime() ?? Infinity));
  const nextUp = milestones.find((m) => m.at && m.at > event.serverNow);
  const statusOf = (m: (typeof milestones)[number]): Status =>
    m.at === null ? "tba" : m.at <= event.serverNow ? "past" : m === nextUp ? "next" : "upcoming";
  const allDone = milestones.every((m) => m.at && m.at <= event.serverNow);
  const reached = milestones.filter((m) => statusOf(m) === "past").length;

  return (
    <Page className="mx-auto max-w-5xl">
      <PageHeader icon={CalendarClock} title="Timeline" subtitle="The road to Christmas, one stop at a time. Scroll down and watch each one come to life.">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2 rounded-xl px-3 font-semibold text-pine transition duration-200 ease-out-soft hover:bg-paper hover:text-santa active:scale-[0.97]"
        >
          <ArrowLeft className="size-4" aria-hidden /> Back to dashboard
        </Link>
      </PageHeader>

      {/* Next stop, and the whole road at a glance */}
      <section
        className="rise relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-pine-deep via-pine to-pine-light px-6 py-7 text-cream shadow-[var(--shadow-lift)] sm:px-10"
        style={{ "--i": 1 } as React.CSSProperties}
      >
        <Snowfall count={24} />
        <div aria-hidden className="absolute -top-20 -right-20 -z-10 size-72 rounded-full bg-gold/20 blur-3xl" />
        <div aria-hidden className="absolute -bottom-24 -left-16 -z-10 size-64 rounded-full bg-santa/30 blur-3xl" />
        {nextUp?.at ? (
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <p className="text-xs font-bold tracking-[0.25em] text-gold uppercase">Next stop</p>
              <h2 className="mt-1 font-script text-5xl leading-none sm:text-6xl">{SCENES[nextUp.kind].label}</h2>
              <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-cream/80">
                <CalendarClock className="size-4 text-gold" aria-hidden /> {formatDateTimeIST(nextUp.at)}
              </p>
            </div>
            <CountdownTiles target={nextUp.at.toISOString()} serverNow={serverNow} />
          </div>
        ) : (
          <div>
            <p className="text-xs font-bold tracking-[0.25em] text-gold uppercase">{allDone ? "That's a wrap" : "Coming soon"}</p>
            <h2 className="mt-1 font-script text-5xl leading-none sm:text-6xl">{allDone ? "What a season!" : "Dates are on their way"}</h2>
            <p className="mt-2 text-cream/80">
              {allDone ? "Every stop on the road has been reached. Thank you for playing!" : "The organisers will announce the dates soon."}
            </p>
          </div>
        )}

        <nav aria-label="Stops on the road" className="mt-7 rounded-2xl bg-white/5 px-2 pt-4 pb-3 ring-1 ring-white/10 sm:px-4">
          <p className="mb-3 px-2 text-xs font-bold tracking-wider text-cream/70 uppercase">
            {reached} of {milestones.length} stops reached
          </p>
          <ol className="grid gap-1" style={{ gridTemplateColumns: `repeat(${milestones.length}, minmax(0, 1fr))` }}>
            {milestones.map((m, i) => {
              const status = statusOf(m);
              const Icon = SCENES[m.kind].icon;
              return (
                <li key={m.kind} className="relative">
                  {i > 0 && (
                    <span
                      aria-hidden
                      className={`absolute top-5 right-1/2 h-1 w-full -translate-y-1/2 rounded-full ${status === "past" || status === "next" ? "bg-gold" : "bg-white/15"}`}
                    />
                  )}
                  <a href={`#stop-${m.kind}`} className="group relative flex min-h-11 flex-col items-center gap-1.5 rounded-xl text-center">
                    <span
                      className={`relative inline-flex size-10 items-center justify-center rounded-full transition duration-300 ease-out-soft group-hover:scale-110 ${
                        status === "past"
                          ? "bg-gold text-pine-deep"
                          : status === "next"
                            ? "tl-pulse bg-santa text-white"
                            : "bg-pine-deep/60 text-cream/70 ring-1 ring-white/20"
                      }`}
                    >
                      {status === "past" ? <Check className="size-5" aria-hidden /> : <Icon className="size-5" aria-hidden />}
                    </span>
                    <span className={`hidden text-[11px] leading-tight font-bold sm:block ${status === "next" ? "text-gold" : "text-cream/75"}`}>
                      {SCENES[m.kind].short}
                    </span>
                    <span className="sr-only">
                      {SCENES[m.kind].label}: {status === "past" ? "done" : status === "next" ? "next up" : status === "upcoming" ? "coming up" : "date to be announced"}
                    </span>
                  </a>
                </li>
              );
            })}
          </ol>
        </nav>
      </section>

      <ScrollStory className="relative isolate pt-4 pb-2">
        {/* Drifting stars and flakes, behind everything */}
        <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
          {DRIFT.map(({ icon: Icon, top, left, size, s, tone }, i) => (
            <Icon key={i} className={`tl-drift absolute ${size} ${tone}`} style={{ top, left, "--s": s } as React.CSSProperties} />
          ))}
        </div>

        <div className="relative">
          {/* The rope: a dashed track that fills, with lamps lighting up and a star riding
              along. It ends at the centre of the finale badge below. */}
          <div data-rope aria-hidden className="pointer-events-none absolute top-0 bottom-6 left-5 w-1.5 -translate-x-1/2 md:bottom-8 md:left-1/2">
            <div className="absolute inset-0 rounded-full bg-[repeating-linear-gradient(to_bottom,rgb(212_169_79/0.45)_0_10px,transparent_10px_18px)]" />
            <div className="tl-line-fill absolute inset-0 rounded-full bg-gradient-to-b from-gold via-santa to-pine" />
            {Array.from({ length: LAMPS }, (_, i) => {
              const at = (i + 0.5) / LAMPS;
              const color = LAMP_COLORS[i % LAMP_COLORS.length];
              return (
                <span key={i} className="tl-lamp absolute left-1/2 -translate-x-1/2" style={{ top: `${at * 100}%`, "--at": at } as React.CSSProperties}>
                  <span
                    className="bulb fx block size-2.5 rounded-full"
                    style={{ background: color, boxShadow: `0 0 8px 2px ${color}99`, "--d": `${(i * 0.37) % 2.2}s` } as React.CSSProperties}
                  />
                </span>
              );
            })}
            <span className="tl-line-star absolute top-0 left-1/2 z-20 text-gold">
              <Star className="size-7 fill-gold" />
            </span>
          </div>

          <ol className="relative space-y-14 md:space-y-24">
            {milestones.map((m, i) => {
              const scene = SCENES[m.kind];
              const Icon = scene.icon;
              const status = statusOf(m);
              const flip = i % 2 === 1;
              return (
                <li
                  key={m.kind}
                  id={`stop-${m.kind}`}
                  data-scene
                  className="tl-scene relative scroll-mt-28 pl-12 md:pl-0"
                  style={{ "--dir": flip ? -1 : 1 } as React.CSSProperties}
                >
                  <span
                    aria-hidden
                    className={`tl-node absolute top-8 left-5 z-10 inline-flex size-11 items-center justify-center rounded-full shadow-[var(--shadow-soft)] ring-4 ring-cream md:top-1/2 md:left-1/2 ${
                      status === "past" ? "bg-pine text-gold" : status === "next" ? "tl-pulse bg-santa text-white" : "bg-paper text-gold-ink"
                    }`}
                  >
                    {status === "past" ? <Check className="size-5" /> : <Icon className="size-5" />}
                  </span>
                  <div className={`flex flex-col gap-5 md:items-center md:gap-24 ${flip ? "md:flex-row-reverse" : "md:flex-row"}`}>
                    <article
                      className={`tl-card relative overflow-hidden rounded-3xl border p-5 shadow-[var(--shadow-soft)] sm:p-6 md:flex-1 ${
                        status === "next"
                          ? "border-santa/40 bg-paper ring-4 ring-santa/10"
                          : status === "past"
                            ? "border-pine/25 bg-gradient-to-br from-paper to-pine/5"
                            : "border-gold/35 bg-paper"
                      }`}
                    >
                      <span aria-hidden className="pointer-events-none absolute -top-4 right-4 font-script text-8xl leading-none text-gold/20 select-none">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <div aria-hidden className={`absolute inset-x-0 top-0 h-1.5 ${status === "next" ? "bg-santa" : status === "past" ? "bg-pine" : "bg-gold/40"}`} />
                      <p className="relative text-[11px] font-bold tracking-[0.2em] text-gold-ink uppercase">
                        Stop {i + 1} of {milestones.length}
                      </p>
                      <div className="relative mt-2">
                        <StatusChip status={status} at={m.at} serverNow={serverNow} />
                      </div>
                      <h2 className={`relative mt-3 font-script text-4xl leading-none ${status === "next" ? "text-santa" : "text-pine"}`}>{scene.label}</h2>
                      <p className="relative mt-2 flex items-center gap-1.5 text-sm font-semibold text-muted">
                        <CalendarClock className="size-4 shrink-0 text-gold-ink" aria-hidden />
                        {m.at ? formatDateTimeIST(m.at) : "Date to be announced"}
                      </p>
                      <p className="relative mt-3">{scene.blurb}</p>
                    </article>
                    <div aria-hidden className="tl-art md:flex-1">
                      <SceneArt kind={m.kind} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>

          {/* End of the road: the rope stops at this badge's centre, and it lights up when reached. */}
          <div className="relative mt-16 h-12 md:h-16">
            <span className="tl-end absolute top-0 left-5 z-10 flex size-12 items-center justify-center rounded-2xl bg-pine shadow-[var(--shadow-lift)] ring-4 ring-cream md:left-1/2 md:size-16">
              <span aria-hidden className="tl-end-glow absolute -inset-4 -z-10 rounded-[2rem] bg-gold/50 blur-xl" />
              <TreeLogo className="size-8 md:size-10" />
            </span>
          </div>
        </div>

        {/* Finale */}
        <section className="tl-finale relative isolate mt-6 overflow-hidden rounded-[2rem] bg-gradient-to-br from-santa-dark via-santa to-[#c0392b] px-6 py-10 text-center text-cream shadow-[var(--shadow-lift)]">
          <Snowfall count={22} />
          <div aria-hidden className="absolute -top-16 left-1/2 -z-10 size-72 -translate-x-1/2 rounded-full bg-gold/30 blur-3xl" />
          <p className="text-xs font-bold tracking-[0.3em] text-gold uppercase">End of the road</p>
          <p className="mt-2 font-script text-5xl leading-none sm:text-6xl">Merry Christmas, RBS!</p>
          <p className="mx-auto mt-3 max-w-md text-cream/85">
            {allDone ? "Every stop reached. Thank you for playing!" : "That's every stop. Until then, keep your wishlist fresh and the secret safe."}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <LinkButton href="/wishlist" variant="glass">
              <ScrollText className="size-4" aria-hidden /> My wishlist
            </LinkButton>
            <LinkButton href="/" variant="glass">
              <ArrowLeft className="size-4" aria-hidden /> Back to dashboard
            </LinkButton>
          </div>
        </section>
      </ScrollStory>
    </Page>
  );
}
