"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowDown, Gift, Search, Trophy } from "lucide-react";
import { Snowfall } from "@/components/festive/effects";
import { Surface } from "@/components/ui";
import type { RevealAward, RevealPerson, RevealView } from "@/lib/server/draw/reveal";
import type { AwardKey } from "@/lib/reveal-awards";

type Revealed = Extract<RevealView, { kind: "revealed" }>;

const AWARDS: Record<AwardKey, { title: string; blurb: string }> = {
  sherlock: { title: "Sherlock Holmes", blurb: "Cracked the most Santas. Elementary." },
  own_case: { title: "Solved My Own Case", blurb: "Named their own Santa correctly. Spooky." },
  disguise: { title: "Master of Disguise", blurb: "Fooled the most detectives and walked away whistling." },
  bluff: { title: "Bluff Master", blurb: "Played detective about their own Child. Nobody noticed." },
  framed: { title: "Prime Suspect", blurb: "Wrongly accused the most. Innocent, your honour!" },
  chatty: { title: "Chatterbox", blurb: "Dropped the most hints for their Child. Subtle as a sleigh bell." },
  wrong: { title: "Confidently Wrong", blurb: "Most wrong guesses. Never doubted. Never right." },
};

const names = (p: RevealPerson[]) => p.map((x) => x.displayName).join(" & ");

/** Fixed pseudo-random confetti, so server and client markup match. */
const CONFETTI = Array.from({ length: 36 }, (_, i) => ({
  left: (i * 37) % 100,
  delay: (i % 9) * 90,
  dur: 1800 + ((i * 53) % 1400),
  drift: ((i * 29) % 90) - 45,
  color: ["bg-gold", "bg-santa", "bg-berry", "bg-pine-light", "bg-cream"][i % 5],
}));

function Confetti() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
      {CONFETTI.map((c, i) => (
        <span
          key={i}
          className={`confetti absolute top-0 h-3 w-2 rounded-sm ${c.color}`}
          style={{ left: `${c.left}%`, animationDelay: `${c.delay}ms`, animationDuration: `${c.dur}ms`, "--drift": `${c.drift}px` } as React.CSSProperties}
        />
      ))}
    </div>
  );
}

const ROASTS = [
  "Fun fact: they had no idea you were wondering.",
  "They've been quietly judging your wishlist this whole time.",
  "Yes, that was them acting innocent in the group chat.",
  "They deny everything. As is tradition.",
];

function Stage({ view, onDone }: { view: Revealed; onDone: () => void }) {
  const [step, setStep] = useState<"closed" | "count" | "open">("closed");
  const [n, setN] = useState(3);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  useEffect(() => {
    if (step !== "count") return;
    const t = setTimeout(() => {
      if (n > 1) {
        setN(n - 1);
      } else {
        setN(0);
        setStep("open");
        done.current();
      }
    }, 800);
    return () => clearTimeout(t);
  }, [step, n]);

  const mine = view.mine;
  return (
    <section className="rise relative isolate mt-6 overflow-hidden rounded-[2rem] bg-gradient-to-b from-pine-deep via-pine to-pine-light px-4 py-12 text-center text-cream shadow-[var(--shadow-lift)]">
      <Snowfall count={30} />
      {step === "open" && <Confetti />}

      {step === "closed" && (
        <>
          <button
            type="button"
            onClick={() => setStep("count")}
            className="wait-gift fx mx-auto block cursor-pointer text-9xl transition duration-200 hover:scale-105 active:scale-95"
            aria-label="Open the gift"
          >
            🎁
          </button>
          <p className="mt-4 font-script text-4xl text-gold">It&apos;s happening!</p>
          <p className="mt-1 text-cream/85">Tap the gift to find out who your Secret Santa was.</p>
        </>
      )}

      {step === "count" && (
        <div aria-live="assertive" className="grid min-h-48 place-items-center">
          <span key={n} className="count-pop font-script text-9xl text-gold">
            {n || "🎉"}
          </span>
        </div>
      )}

      {step === "open" && (
        <div className="pop relative">
          {mine ? (
            <>
              <p className="text-sm font-semibold tracking-wider text-cream/70 uppercase">Your Secret Santa was...</p>
              <p className="mt-2 font-script text-5xl text-gold sm:text-6xl">{mine.santa.displayName}</p>
              <p className="mx-auto mt-3 max-w-sm text-cream/90">{ROASTS[mine.santa.username.length % ROASTS.length]}</p>
              <p className="mt-5 text-sm text-cream/75">
                And you looked after <strong className="text-cream">{mine.child.displayName}</strong>.
                {mine.hintsForMe > 0 && ` ${mine.hintsForMe} hint${mine.hintsForMe === 1 ? "" : "s"} were written just for you.`}
              </p>
              {mine.suspects.length > 0 && (
                <p className="mt-2 text-sm text-cream/75">You suspected: {mine.suspects.map((s) => s.displayName).join(", ")}.</p>
              )}
            </>
          ) : (
            <p className="font-script text-4xl text-gold">You weren&apos;t in the draw, so enjoy the show!</p>
          )}
          <p className="mt-6 inline-flex items-center gap-1 text-sm text-cream/70">
            <ArrowDown className="size-4" aria-hidden /> Scroll for everyone else&apos;s secrets
          </p>
        </div>
      )}
    </section>
  );
}

function Chain({ chain }: { chain: Revealed["chains"][number] }) {
  return (
    <ol className="mt-3 grid gap-2">
      {chain.map((p, i) => (
        <li key={p.santa.username + i} className="rise flex flex-wrap items-center gap-2 rounded-2xl bg-cream px-4 py-3" style={{ "--i": i } as React.CSSProperties}>
          <span className="font-bold text-pine">{p.santa.displayName}</span>
          <Gift className="size-4 text-santa" aria-hidden />
          <span className="font-bold text-santa">{p.child.displayName}</span>
          <span className="basis-full text-xs text-muted sm:ml-auto sm:basis-auto">
            {p.hints} hint{p.hints === 1 ? "" : "s"}
            {p.right + p.wrong > 0 && ` · ${p.right} right, ${p.wrong} wrong guess${p.wrong === 1 ? "" : "es"}`}
          </span>
        </li>
      ))}
    </ol>
  );
}

function AwardCard({ a, i }: { a: RevealAward; i: number }) {
  const meta = AWARDS[a.key];
  return (
    <li className="rise rounded-2xl border border-gold/40 bg-cream p-4" style={{ "--i": i } as React.CSSProperties}>
      <p className="flex items-center gap-2 font-bold text-gold-ink">
        <Trophy className="size-4" aria-hidden /> {meta.title}
      </p>
      <p className="mt-1 font-script text-2xl text-pine">{names(a.winners)}</p>
      <p className="mt-1 text-sm text-muted">
        {meta.blurb} <span className="whitespace-nowrap">({a.count}x)</span>
      </p>
    </li>
  );
}

export function RevealShow({ view }: { view: Revealed }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Stage view={view} onDone={() => setOpen(true)} />
      {open && (
        <div className="mt-6 grid gap-6">
          <Surface className="rise">
            <h2 className="font-script text-3xl text-pine">Who gave to whom</h2>
            <p className="text-sm text-muted">The whole gift chain: each Santa gave to the next person.</p>
            {view.chains.map((chain, i) => (
              <Chain key={i} chain={chain} />
            ))}
          </Surface>

          {view.awards.length > 0 && (
            <Surface className="rise" style={{ "--i": 1 } as React.CSSProperties}>
              <h2 className="flex items-center gap-2 font-script text-3xl text-pine">
                <Search className="size-6" aria-hidden /> Detective Awards
              </h2>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                {view.awards.map((a, i) => (
                  <AwardCard key={a.key} a={a} i={i} />
                ))}
              </ul>
            </Surface>
          )}

          <p className="text-center text-sm text-muted">The Hint Board now shows who wrote each hint. Merry Christmas!</p>
        </div>
      )}
    </>
  );
}
