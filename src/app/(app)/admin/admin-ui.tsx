import Link from "next/link";
import type { ReactNode } from "react";
import { Check, type LucideIcon } from "lucide-react";
import type { EventState } from "@/lib/server/event";

// Building blocks shared by the admin pages. Counts and states only.

export const STATE_LABEL: Record<EventState, string> = {
  registration_open: "Registration open",
  registration_closed: "Registration closed",
  generated: "Names drawn",
  locked: "Locked (gift exchange)",
  revealed: "Revealed",
};

const STEPS: { state: EventState; short: string }[] = [
  { state: "registration_open", short: "Sign-ups" },
  { state: "registration_closed", short: "Closed" },
  { state: "generated", short: "Drawn" },
  { state: "locked", short: "Locked" },
  { state: "revealed", short: "Revealed" },
];

/** What the admins should do next at each stage. */
export const NEXT_STEP: Record<EventState, { text: string; cta?: { href: string; label: string } }> = {
  registration_open: {
    text: "People are signing up. Approve new accounts, then close registration once everyone is in.",
    cta: { href: "/admin/draw", label: "Close registration" },
  },
  registration_closed: {
    text: "Registration is closed. Draw the names when you're ready.",
    cta: { href: "/admin/draw", label: "Draw names" },
  },
  generated: {
    text: "Names are drawn and people are spinning. Lock the draw before the gift exchange.",
    cta: { href: "/admin/draw", label: "Lock the draw" },
  },
  locked: {
    text: "The gift exchange is under way. Once everyone has their gifts, start the Big Reveal.",
    cta: { href: "/admin/draw", label: "Big Reveal" },
  },
  revealed: { text: "The Big Reveal is done. What a season!" },
};

/** The five stages of the event as a horizontal stepper. `tone="dark"` for evergreen backgrounds. */
export function StageStepper({ state, tone = "light" }: { state: EventState; tone?: "light" | "dark" }) {
  const current = STEPS.findIndex((s) => s.state === state);
  const dark = tone === "dark";
  return (
    <ol aria-label="Event stages" className="grid grid-cols-5 gap-1">
      {STEPS.map((s, i) => {
        const done = i < current;
        const on = i === current;
        return (
          <li key={s.state} aria-current={on ? "step" : undefined} className="relative flex flex-col items-center gap-2 text-center">
            {i > 0 && (
              <span
                aria-hidden
                className={`absolute top-4 right-1/2 h-1 w-full -translate-y-1/2 rounded-full ${
                  i <= current ? "bg-gold" : dark ? "bg-white/15" : "bg-gold/25"
                }`}
              />
            )}
            <span
              className={`relative z-10 inline-flex size-8 items-center justify-center rounded-full text-sm font-bold transition duration-300 ${
                on
                  ? "bg-santa text-white shadow-[0_0_0_4px_rgb(212_169_79/0.45)]"
                  : done
                    ? "bg-gold text-pine-deep"
                    : dark
                      ? "bg-white/10 text-cream/60 ring-1 ring-white/20"
                      : "bg-paper text-muted ring-1 ring-gold/40"
              }`}
            >
              {done ? <Check className="size-4" aria-hidden /> : i + 1}
            </span>
            <span className={`text-[11px] leading-tight font-bold sm:text-xs ${on ? (dark ? "text-gold" : "text-santa") : dark ? "text-cream/70" : "text-muted"}`}>
              {s.short}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A card with an icon, a title and optional link, for grouping related numbers. */
export function AdminCard({
  icon: Icon,
  title,
  href,
  linkLabel = "Open",
  children,
  className = "",
  style,
}: {
  icon: LucideIcon;
  title: string;
  href?: string;
  linkLabel?: string;
  children: ReactNode;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <section className={`rise flex flex-col rounded-3xl border border-gold/35 bg-paper p-5 shadow-[var(--shadow-soft)] ${className}`} style={style}>
      <div className="mb-4 flex items-center gap-3">
        <span className="inline-flex size-10 shrink-0 items-center justify-center rounded-2xl bg-pine/10 text-pine">
          <Icon className="size-5" aria-hidden />
        </span>
        <h2 className="mr-auto text-lg font-bold">{title}</h2>
        {href && (
          <Link
            href={href}
            className="inline-flex min-h-11 items-center rounded-xl px-3 text-sm font-bold text-pine transition duration-200 ease-out-soft hover:bg-cream hover:text-santa active:scale-[0.97]"
          >
            {linkLabel} <span aria-hidden className="ml-1">→</span>
          </Link>
        )}
      </div>
      <div className="flex-1">{children}</div>
    </section>
  );
}

/** One number with a label. */
export function Stat({ label, value, tone = "ink" }: { label: string; value: ReactNode; tone?: "ink" | "santa" }) {
  return (
    <div className="rounded-2xl bg-cream/70 px-4 py-3">
      <dt className="text-xs font-bold tracking-wide text-muted uppercase">{label}</dt>
      <dd className={`mt-0.5 text-2xl font-bold tabular-nums ${tone === "santa" ? "text-santa" : "text-ink"}`}>{value}</dd>
    </div>
  );
}

/** "x of y" with a progress bar that grows in. */
export function Meter({ label, value, total, i = 0 }: { label: string; value: number; total: number; i?: number }) {
  const ratio = total > 0 ? Math.min(1, value / total) : 0;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="font-semibold">{label}</span>
        <span className="font-bold tabular-nums">
          {value} <span className="font-semibold text-muted">/ {total}</span>
        </span>
      </div>
      <div
        className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-gold/20"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={value}
      >
        <div
          className="grow-x h-full rounded-full bg-gradient-to-r from-pine to-pine-light"
          style={{ transform: `scaleX(${ratio.toFixed(3)})`, "--i": i } as React.CSSProperties}
        />
      </div>
    </div>
  );
}
