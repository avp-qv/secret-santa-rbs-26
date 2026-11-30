import "./timeline.css";
import Link from "next/link";
import { ArrowLeft, BookHeart, CalendarClock, Check, Disc3, Gift, Hourglass, PartyPopper, ScrollText, Star, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { Countdown, CountdownTiles } from "@/components/countdown";
import { Snowfall, TreeLogo } from "@/components/festive/effects";
import { Page } from "@/components/page";
import { PageHeader } from "@/components/ui";
import { formatDateTimeIST } from "@/lib/format";
import { requireMember } from "@/lib/server/auth/current-user";
import { getEventInfo, getEventOverview } from "@/lib/server/event";
import { SceneArt, type SceneKind } from "./scenes";
import { ScrollStory } from "./scroll-story";

export const metadata = { title: "Timeline · RBS Secret Santa" };

const SCENES: Record<SceneKind, { label: string; icon: LucideIcon; blurb: string }> = {
  wishlist: { label: "Wishlists open", icon: ScrollText, blurb: "Write your letter to Santa. A few ideas help your Santa pick something you'll love." },
  registration: { label: "Registration closes", icon: BookHeart, blurb: "The wish book closes. Everyone with an approved account is in the draw." },
  draw: { label: "Names drawn", icon: Disc3, blurb: "The elves draw names. Spin the wheel to find out who you're Secret Santa for." },
  exchange: { label: "Gift exchange", icon: Gift, blurb: "Presents go under the tree. Keep a straight face!" },
  dinner: { label: "Team dinner", icon: UtensilsCrossed, blurb: "Good food, good company and the whole RBS team around one table." },
  reveal: { label: "Big Reveal", icon: PartyPopper, blurb: "The curtain lifts and everyone finds out who their Secret Santa was." },
};

type Status = "past" | "next" | "upcoming" | "tba";

const LAMPS = 16;
const LAMP_COLORS = ["#e0434a", "#f2c14e", "#4fb286", "#f7f3e8", "#6aa6e8"];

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

      {/* Next stop */}
      <section
        className="rise relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-br from-pine-deep via-pine to-pine-light px-6 py-7 text-cream shadow-[var(--shadow-lift)] sm:px-10"
        style={{ "--i": 1 } as React.CSSProperties}
      >
        <Snowfall count={24} />
        <div aria-hidden className="absolute -top-20 -right-20 -z-10 size-72 rounded-full bg-gold/20 blur-3xl" />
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
      </section>

      <ScrollStory className="relative pt-4 pb-2">
        {/* The rope: a dashed track that fills, with lamps lighting up and a star riding along. */}
        <div aria-hidden className="pointer-events-none absolute top-0 bottom-0 left-5 w-1.5 -translate-x-1/2 md:left-1/2">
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
          <span className="tl-line-star absolute top-0 left-1/2 text-gold">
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
              <li key={m.kind} data-scene className="tl-scene relative pl-12 md:pl-0" style={{ "--dir": flip ? -1 : 1 } as React.CSSProperties}>
                <span
                  aria-hidden
                  className={`tl-node absolute top-8 left-5 z-10 inline-flex size-11 items-center justify-center rounded-full shadow-[var(--shadow-soft)] ring-4 ring-cream md:top-1/2 md:left-1/2 ${
                    status === "past" ? "bg-pine text-gold" : status === "next" ? "bg-santa text-white" : "bg-paper text-gold-ink"
                  }`}
                >
                  {status === "past" ? <Check className="size-5" /> : <Icon className="size-5" />}
                </span>
                <div className={`flex flex-col gap-5 md:items-center md:gap-24 ${flip ? "md:flex-row-reverse" : "md:flex-row"}`}>
                  <article
                    className={`tl-card rounded-3xl border bg-paper p-5 shadow-[var(--shadow-soft)] sm:p-6 md:flex-1 ${
                      status === "next" ? "border-santa/40 ring-4 ring-santa/10" : "border-gold/35"
                    }`}
                  >
                    <StatusChip status={status} at={m.at} serverNow={serverNow} />
                    <h2 className={`mt-3 font-script text-4xl leading-none ${status === "next" ? "text-santa" : "text-pine"}`}>{scene.label}</h2>
                    <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-muted">
                      <CalendarClock className="size-4 shrink-0 text-gold-ink" aria-hidden />
                      {m.at ? formatDateTimeIST(m.at) : "Date to be announced"}
                    </p>
                    <p className="mt-3">{scene.blurb}</p>
                  </article>
                  <div aria-hidden className="tl-art md:flex-1">
                    <SceneArt kind={m.kind} />
                  </div>
                </div>
              </li>
            );
          })}
        </ol>

        {/* End of the road */}
        <div className="relative mt-14 min-h-14 pl-12 md:pl-0 md:text-center">
          <span className="absolute top-0 left-5 z-10 flex size-14 -translate-x-1/2 items-center justify-center rounded-2xl bg-pine shadow-[var(--shadow-lift)] ring-4 ring-cream md:relative md:left-auto md:mx-auto md:translate-x-0">
            <TreeLogo className="size-9" />
          </span>
          <p className="pt-2 font-script text-4xl text-santa md:pt-3">Merry Christmas, RBS!</p>
        </div>
      </ScrollStory>
    </Page>
  );
}
