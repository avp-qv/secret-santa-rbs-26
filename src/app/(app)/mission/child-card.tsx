"use client";

import Link from "next/link";
import { Building2, Eye, EyeOff, Gift, Heart, MessagesSquare, Plane, Sparkles } from "lucide-react";
import { useState } from "react";
import { GiftPeek } from "@/components/gift-peek";
import { Badge, buttonClass } from "@/components/ui";
import { WishLinks, WishNote, WishText } from "@/components/wish-details";
import { PRIORITY_LABELS } from "@/lib/wishlist-labels";
import type { ChildView } from "@/lib/server/draw/mission";
import { Bow, Flourish, Holly } from "./festive-bits";

const PRIORITY_TONE = { 1: "red", 2: "green", 3: "gold" } as const;

/**
 * Who you're buying for, as a gift tag. Starts blurred on return visits (tap to
 * show) so a glance at your screen in the office doesn't give it away.
 */
export function ChildCard({ child, startHidden }: { child: ChildView; startHidden: boolean }) {
  const [hidden, setHidden] = useState(startHidden);
  const loved = child.items.filter((i) => i.priority === 1).length;
  const blur = `transition duration-500 ease-out-soft ${hidden ? "blur-sm select-none" : ""}`;

  const facts = [
    { icon: Gift, value: String(child.items.length), label: child.items.length === 1 ? "wishlist idea" : "wishlist ideas" },
    { icon: Heart, value: String(loved), label: "they'd love" },
    child.isRemote ? { icon: Plane, value: "Remote", label: "works from afar" } : { icon: Building2, value: "Office", label: "hand it over" },
  ];

  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-gold/50 bg-paper shadow-[var(--shadow-lift)]">
      {/* The tag: red wrapping paper with a punched hole, twine and a bow */}
      <div className="tag-paper relative bg-gradient-to-br from-santa to-santa-dark px-5 pt-12 pb-12 text-white sm:px-8">
        <svg aria-hidden viewBox="0 0 60 40" className="absolute top-0 left-1/2 h-10 w-16 -translate-x-1/2">
          <path d="M22 0 C 20 14 26 26 30 30 C 34 26 40 14 38 0" fill="none" stroke="#d9b98a" strokeWidth="2.2" strokeLinecap="round" />
        </svg>
        <span aria-hidden className="absolute top-7 left-1/2 size-5 -translate-x-1/2 rounded-full bg-paper shadow-inner ring-4 ring-gold/80" />
        <div aria-hidden className="bow-sway fx absolute -top-1 -right-1 w-16 sm:w-24">
          <Bow className="w-full" />
        </div>
        <Holly className="absolute top-3 left-3 w-12 opacity-90 sm:w-14" />

        <p className="mt-3 flex items-center justify-center gap-2 text-center text-xs font-bold tracking-[0.25em] text-gold uppercase">
          <Sparkles className="size-3.5" aria-hidden /> You are Secret Santa for <Sparkles className="size-3.5" aria-hidden />
        </p>

        <div className="mt-3 flex items-center justify-center gap-2 sm:gap-4">
          <Holly className="w-10 shrink-0 sm:w-14" />
          <div className="relative min-w-0 overflow-hidden px-4 py-2 shadow-[var(--shadow-soft)] ring-2 ring-gold/70">
            <p
              className={`text-center font-script text-6xl leading-none break-words text-santa transition duration-500 ease-out-soft sm:text-7xl ${
                hidden ? "blur-lg select-none" : ""
              }`}
              aria-hidden={hidden}
            >
              {child.displayName}
            </p>
            {!hidden && <span aria-hidden className="glint fx pointer-events-none absolute inset-y-0 left-0 w-1/3" style={{ "--d": "0.8s" } as React.CSSProperties} />}
          </div>
          <Holly className="w-10 shrink-0 sm:w-14" flip />
        </div>
        <Flourish className="mx-auto mt-2 w-52 max-w-full sm:w-64" />

        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => setHidden((h) => !h)}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border-2 border-gold bg-cream px-5 text-sm font-bold text-santa-dark shadow-[var(--shadow-soft)] transition duration-200 hover:bg-white active:scale-95"
          >
            {hidden ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
            {hidden ? "Tap to show" : "Hide"}
          </button>
          {hidden && <span className="sr-only">Name hidden. Use the Tap to show button to reveal it.</span>}
        </div>
      </div>

      {/* Wax seal where the tag meets the card */}
      <div aria-hidden className="relative z-10 -mt-8 flex justify-center">
        <span className="inline-flex size-16 items-center justify-center rounded-full bg-gradient-to-br from-berry via-santa to-santa-dark text-gold shadow-[var(--shadow-lift)] ring-4 ring-paper">
          <span className="inline-flex size-12 items-center justify-center rounded-full border-2 border-dashed border-gold/60">
            <Gift className="size-6" />
          </span>
        </span>
      </div>

      <div className="space-y-5 p-5 pt-3 sm:p-7 sm:pt-4">
        <ul className={`grid grid-cols-3 gap-2 sm:gap-3 ${blur}`} aria-hidden={hidden}>
          {facts.map(({ icon: Icon, value, label }, i) => (
            <li key={label} className="rise flex flex-col items-center rounded-2xl border border-gold/30 bg-cream/70 px-2 py-3 text-center" style={{ "--i": i } as React.CSSProperties}>
              <Icon className="size-5 text-santa" aria-hidden />
              <span className="mt-1 text-lg leading-tight font-bold text-pine">{value}</span>
              <span className="text-xs text-muted">{label}</span>
            </li>
          ))}
        </ul>

        {!hidden && child.isRemote && (
          <p className="flex items-center gap-2 rounded-2xl bg-pine/5 px-4 py-3 text-sm">
            <Plane className="size-4 shrink-0 text-pine" aria-hidden />
            They work remotely, so plan how the gift will reach them.
          </p>
        )}

        {/* inert: while blurred, the shop links can't be tabbed to or clicked. */}
        <div className={blur} aria-hidden={hidden} inert={hidden}>
          <h2 className="flex items-center gap-2 font-script text-3xl text-pine">
            <Gift className="size-5 text-santa" aria-hidden /> Their wishlist
          </h2>
          {child.items.length === 0 ? (
            <p className="mt-2 rounded-2xl border border-dashed border-gold/50 bg-cream/60 px-4 py-5 text-center text-muted">
              No ideas yet. Check back later, or watch your messages for hints from your Child.
            </p>
          ) : (
            <ol className="mt-3 space-y-2">
              {child.items.map((item, i) => (
                <li
                  key={item.id}
                  className="rise flex items-start gap-3 rounded-2xl border border-gold/30 bg-white px-4 py-3 transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:shadow-[var(--shadow-soft)]"
                  style={{ "--i": i + 3 } as React.CSSProperties}
                >
                  <span aria-hidden className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-gold/40 to-gold/15 font-script text-xl text-gold-ink ring-1 ring-gold/50">
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                      <WishText text={item.text} className="min-w-0 flex-1 pt-1" />
                      <Badge tone={PRIORITY_TONE[item.priority]} className="mt-1">
                        {PRIORITY_LABELS[item.priority]}
                      </Badge>
                    </div>
                    <WishLinks links={item.links} />
                    <WishNote note={item.note} />
                    {item.images.length > 0 && <GiftPeek images={item.images} title={item.text} />}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>

        <div className="flex flex-wrap justify-center gap-3">
          <Link href="/messages" className={buttonClass("secondary", "md")}>
            <MessagesSquare className="size-4" aria-hidden /> Messages from your Child
          </Link>
          <Link href="/wishlists" className={buttonClass("quiet", "md")}>
            <Gift className="size-4" aria-hidden /> Browse all wishlists
          </Link>
        </div>

        <p className="border-t border-gold/25 pt-3 text-center text-xs text-muted">
          Keep it secret! Admins can&apos;t see pairings either, except in a logged emergency.
        </p>
      </div>
    </section>
  );
}
