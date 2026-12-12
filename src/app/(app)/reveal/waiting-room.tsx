"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Snowfall, StringLights } from "@/components/festive/effects";
import { CountdownTiles } from "@/components/countdown";

const QUIPS = [
  "Santa is still wrapping the suspense...",
  "Checking the list twice. Then a third time, just to be dramatic.",
  "Somebody just used 'a friend' as a hint. We see you.",
  "The elves are arguing about whose turn it is to open the curtain.",
  "Rudolph is warming up his nose for the big moment.",
  "Detective Sherlock is sharpening a candy cane.",
  "Please do not shake your gift to guess who sent it.",
  "Still waiting for the big red button to be pressed...",
  "Fun fact: the longer you stare at this page, the faster nothing happens.",
  "Your Secret Santa is also refreshing this page right now.",
];

export function WaitingRoom({ revealAt, serverNow, participantCount, drawn }: { revealAt: string | null; serverNow: string; participantCount: number; drawn: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((n) => (n + 1) % QUIPS.length), 4200);
    return () => clearInterval(id);
  }, []);

  return (
    <section className="rise relative isolate mt-6 overflow-hidden rounded-[2rem] bg-gradient-to-b from-pine-deep via-pine to-pine-light px-4 pt-14 pb-10 text-center text-cream shadow-[var(--shadow-lift)]">
      <Snowfall count={30} />
      <div aria-hidden className="absolute inset-x-0 top-0">
        <StringLights count={20} />
      </div>

      <div className="relative mx-auto grid size-40 place-items-center" aria-hidden>
        <div className="wait-glow fx absolute inset-0 rounded-full bg-gold/25 blur-2xl" />
        <span className="wait-gift fx text-8xl select-none">🎁</span>
        <span className="wait-zzz fx absolute top-2 right-3 font-script text-3xl text-gold">?</span>
        <span className="wait-zzz fx absolute top-8 right-0 font-script text-2xl text-gold/80 [animation-delay:600ms]">?!</span>
      </div>

      <h2 className="mt-4 font-script text-4xl text-gold sm:text-5xl">
        {drawn ? "The gifts are on their way" : "The reveal is warming up"}
      </h2>
      <p aria-live="polite" key={i} className="pop mx-auto mt-3 min-h-14 max-w-md px-2 text-cream/90">
        {QUIPS[i]}
      </p>

      {revealAt && (
        <div className="mx-auto mt-4 max-w-sm">
          <p className="mb-2 text-xs font-semibold tracking-wider text-cream/70 uppercase">Planned for</p>
          <CountdownTiles target={revealAt} serverNow={serverNow} className="justify-center" />
        </div>
      )}

      <p className="mx-auto mt-6 max-w-md rounded-2xl bg-white/10 px-4 py-3 text-sm text-cream">
        Can&apos;t wait? Until the curtain opens, play detective: use the{" "}
        <Link href="/hints" className="font-bold text-gold underline underline-offset-2">Hint Board</Link> to find your Secret Santa.
      </p>
      <p className="mt-4 text-sm text-cream/75">
        {participantCount} Secret Santas are waiting with you. This page opens by itself when the curtain lifts.
      </p>
    </section>
  );
}
