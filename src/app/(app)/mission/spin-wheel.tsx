"use client";

import { Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { TreeLogo } from "@/components/festive/effects";
import { Button, FormMessage } from "@/components/ui";
import type { ChildView } from "@/lib/server/draw/mission";
import { spinAction } from "./actions";
import { ChildCard } from "./child-card";
import { Confetti } from "./festive-bits";

// Geometry (SVG user units). The wheel is centred on (0, 0); the stand hangs
// below it, so the viewBox is taller than it is wide.
const R = 160; // segment radius; the rims sit outside it
const VIEW_W = 400;
const VIEW_TOP = -200;
const VIEW_H = 456;
/** The wheel centre as a fraction of the container height (for HTML overlays). */
const CENTER_Y = `${(-VIEW_TOP / VIEW_H) * 100}%`;

const SPIN_MS = 5600;
const WINDUP_MS = 420;
const WINDUP_DEG = 16;
const LAND_MS = 1400; // the celebration on the wheel before the card appears

const SEGMENTS = [
  { fill: "url(#sw-red)", text: "#fff", mark: "#ffd166" },
  { fill: "url(#sw-pine)", text: "#fbf6ec", mark: "#d4a94f" },
  { fill: "url(#sw-gold)", text: "#2b2118", mark: "#a4161a" },
  { fill: "url(#sw-cream)", text: "#2b2118", mark: "#a4161a" },
];
const RIM_BULBS = 30;
const BULB_COLORS = ["#fff4d6", "#ff5a5f", "#ffd166"];
const STRIPE_R = R + 5;
const STRIPE_DASH = Math.round(((2 * Math.PI * STRIPE_R) / 80) * 100) / 100;

// Trig results can differ in the last digit between the server and the
// browser, which breaks hydration; rounding keeps the SVG identical.
const r2 = (n: number) => Math.round(n * 100) / 100;

function wedgePath(sweepDeg: number): string {
  // A slice centred on "straight up", spanning ±sweep/2.
  const half = (sweepDeg / 2) * (Math.PI / 180);
  const x = r2(R * Math.sin(half));
  const y = r2(-R * Math.cos(half));
  const large = sweepDeg > 180 ? 1 : 0;
  return `M 0 0 L ${-x} ${y} A ${R} ${R} 0 ${large} 1 ${x} ${y} Z`;
}

const short = (name: string) => (name.length > 13 ? `${name.slice(0, 12)}…` : name);

/** Avoids two neighbouring slices with the same colour where the wheel wraps round. */
function colorFor(i: number, n: number) {
  const c = i % SEGMENTS.length;
  return n > 1 && i === n - 1 && c === 0 ? SEGMENTS[2] : SEGMENTS[c];
}

/** The rotation (in degrees) the browser is currently drawing for an element. */
function currentAngle(el: Element): number {
  const m = getComputedStyle(el).transform.match(/matrix\(([^,]+),\s*([^,]+)/);
  return m ? (Math.atan2(Number(m[2]), Number(m[1])) * 180) / Math.PI : 0;
}

type Phase = "idle" | "windup" | "spinning" | "landed";

/**
 * The wheel is decoration: the server already decided the Child when names
 * were drawn. The spin just asks the server for it and lands on that name.
 */
export function SpinWheel({ names, assignmentChanged }: { names: string[]; assignmentChanged: boolean }) {
  const [rotation, setRotation] = useState(0);
  const [phase, setPhaseState] = useState<Phase>("idle");
  const [winner, setWinner] = useState(-1);
  const [error, setError] = useState<string>();
  const [child, setChild] = useState<ChildView>();
  const [revealed, setRevealed] = useState(false);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);
  const phaseRef = useRef<Phase>("idle");
  const faceRef = useRef<SVGGElement>(null);
  const pointerRef = useRef<HTMLDivElement>(null);

  const segments = names.length > 0 ? names : ["?"];
  const sweep = 360 / segments.length;
  const fontSize = segments.length > 20 ? 10 : segments.length > 12 ? 11.5 : 13;

  function setPhase(p: Phase) {
    phaseRef.current = p;
    setPhaseState(p);
  }

  const land = useCallback(() => {
    if (phaseRef.current !== "spinning") return;
    phaseRef.current = "landed";
    setPhaseState("landed");
    navigator.vibrate?.([18, 40, 18]);
    setTimeout(() => setRevealed(true), LAND_MS);
  }, []);

  // The pointer flicks each time a peg passes under it. Driven by the angle the
  // browser is drawing, so it slows down together with the wheel.
  useEffect(() => {
    if (phase !== "windup" && phase !== "spinning") return;
    let frame = 0;
    let last: number | null = null;
    const step = () => {
      const face = faceRef.current;
      if (face) {
        const a = (((currentAngle(face) + sweep / 2) % 360) + 360) % 360;
        const peg = Math.floor(a / sweep);
        if (last !== null && peg !== last) {
          pointerRef.current?.animate([{ transform: "rotate(-26deg)" }, { transform: "rotate(0deg)" }], {
            duration: 170,
            easing: "cubic-bezier(0.2, 0.8, 0.3, 1)",
          });
        }
        last = peg;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [phase, sweep]);

  // Safety net in case transitionend never arrives (e.g. the tab was hidden).
  useEffect(() => {
    if (phase !== "spinning") return;
    const t = setTimeout(land, SPIN_MS + 500);
    return () => clearTimeout(t);
  }, [phase, land]);

  function onSpin() {
    if (busy.current) return; // ignore double-clicks
    busy.current = true;
    setError(undefined);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Anticipation: lean back a little while the server answers.
    if (!reduce) {
      setRotation((r) => r - WINDUP_DEG);
      setPhase("windup");
    }
    // A little longer than the wind-up transition, so its transitionend has fired first.
    const windup = new Promise((resolve) => setTimeout(resolve, reduce ? 0 : WINDUP_MS + 80));

    startTransition(async () => {
      const [result] = await Promise.all([spinAction(), windup]);
      if (result.error || !result.child) {
        setError(result.error ?? "Something went wrong. Please try again.");
        if (!reduce) setRotation((r) => r + WINDUP_DEG);
        setPhase("idle");
        busy.current = false;
        return;
      }
      setChild(result.child);
      if (reduce) {
        setRevealed(true);
        return;
      }
      const index = Math.max(0, segments.indexOf(result.child.displayName));
      setWinner(index);
      // Land somewhere inside that segment (not always dead centre), under the pointer.
      const jitter = (Math.random() - 0.5) * sweep * 0.6;
      setRotation((current) => {
        const target = (((-index * sweep - jitter) % 360) + 360) % 360;
        const now = ((current % 360) + 360) % 360;
        return current + 7 * 360 + ((target - now + 360) % 360);
      });
      setPhase("spinning");
    });
  }

  if (child && revealed) {
    return (
      <div className="relative space-y-4">
        <Confetti />
        <div className="pop text-center">
          <p className="font-script text-6xl text-gold drop-shadow-[0_2px_0_rgb(0_0_0_/_0.25)]">Ho ho ho!</p>
          <p className="text-cream/80">Your mission has arrived. Keep it secret!</p>
        </div>
        <div className="pop" style={{ animationDelay: "140ms" }}>
          <ChildCard child={child} startHidden={false} />
        </div>
      </div>
    );
  }

  const moving = phase === "windup" || phase === "spinning";
  const transition =
    phase === "spinning"
      ? `transform ${SPIN_MS}ms cubic-bezier(0.12, 0.72, 0.16, 1)`
      : phase === "windup"
        ? `transform ${WINDUP_MS}ms cubic-bezier(0.45, 0, 0.55, 1)`
        : phase === "idle"
          ? "transform 600ms cubic-bezier(0.34, 1.56, 0.64, 1)"
          : "none";

  return (
    <div className="flex flex-col items-center gap-6">
      {assignmentChanged && (
        <p className="rise rounded-2xl border border-white/20 bg-white/10 px-4 py-3 text-center text-cream">
          Your assignment changed (someone joined or left the draw). Spin again to see who you&apos;re buying for now.
        </p>
      )}

      <div
        className="relative"
        style={{ width: "min(380px, 86vw)", aspectRatio: `${VIEW_W} / ${VIEW_H}` }}
        data-lights={moving ? "chase" : phase === "landed" ? "steady" : "twinkle"}
      >
        {/* Light rays and a warm glow behind the wheel */}
        <div aria-hidden className="pointer-events-none absolute left-1/2 aspect-square w-[150%] -translate-x-1/2 -translate-y-1/2" style={{ top: CENTER_Y }}>
          <div className={`wheel-rays fx size-full rounded-full ${moving || phase === "landed" ? "opacity-100" : "opacity-60"}`} />
        </div>
        <div
          aria-hidden
          className="pointer-events-none absolute left-1/2 aspect-square w-[80%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold/30 blur-3xl"
          style={{ top: CENTER_Y }}
        />
        {/* Floor shadow under the stand */}
        <div aria-hidden className="absolute bottom-[-2%] left-1/2 h-[5%] w-[70%] -translate-x-1/2 rounded-[50%] bg-black/35 blur-md" />

        {/* Pointer: a red ornament on a gold cap that flicks as pegs pass */}
        <div aria-hidden className="absolute top-[-3.5%] left-1/2 z-10 w-[12%] -translate-x-1/2">
          <div ref={pointerRef} style={{ transformOrigin: "50% 12%" }}>
            <svg viewBox="0 0 40 58" className="w-full drop-shadow-[0_4px_3px_rgba(0,0,0,0.35)]">
              <defs>
                <radialGradient id="sw-ornament" cx="35%" cy="35%" r="70%">
                  <stop offset="0" stopColor="#ff6b6f" />
                  <stop offset="0.55" stopColor="#c8282d" />
                  <stop offset="1" stopColor="#7f1013" />
                </radialGradient>
              </defs>
              <path d="M20 56 C 10 42 4 34 4 25 A 16 16 0 0 1 36 25 C 36 34 30 42 20 56 Z" fill="url(#sw-ornament)" stroke="#85601a" strokeWidth="2" />
              <ellipse cx="14" cy="22" rx="4" ry="6" fill="#fff" opacity="0.35" transform="rotate(-20 14 22)" />
              <rect x="12" y="2" width="16" height="9" rx="3" fill="#d4a94f" stroke="#85601a" strokeWidth="1.5" />
              <path d="M13 6.5 H27" stroke="#85601a" strokeWidth="1" opacity="0.6" />
              <circle cx="20" cy="27" r="3.5" fill="#ffd166" />
            </svg>
          </div>
        </div>

        <svg viewBox={`${-VIEW_W / 2} ${VIEW_TOP} ${VIEW_W} ${VIEW_H}`} className="relative size-full" role="img" aria-label="Secret Santa wheel">
          <defs>
            <linearGradient id="sw-rim" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#f3d98f" />
              <stop offset="0.45" stopColor="#d4a94f" />
              <stop offset="0.7" stopColor="#a37a28" />
              <stop offset="1" stopColor="#e6c36e" />
            </linearGradient>
            <linearGradient id="sw-stand" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#12241b" />
              <stop offset="0.5" stopColor="#2f5a45" />
              <stop offset="1" stopColor="#12241b" />
            </linearGradient>
            <radialGradient id="sw-red" cx="0" cy="0" r={R} gradientUnits="userSpaceOnUse">
              <stop offset="0.15" stopColor="#7f1013" />
              <stop offset="1" stopColor="#c8282d" />
            </radialGradient>
            <radialGradient id="sw-pine" cx="0" cy="0" r={R} gradientUnits="userSpaceOnUse">
              <stop offset="0.15" stopColor="#12241b" />
              <stop offset="1" stopColor="#2f5a45" />
            </radialGradient>
            <radialGradient id="sw-gold" cx="0" cy="0" r={R} gradientUnits="userSpaceOnUse">
              <stop offset="0.15" stopColor="#b08433" />
              <stop offset="1" stopColor="#ecc977" />
            </radialGradient>
            <radialGradient id="sw-cream" cx="0" cy="0" r={R} gradientUnits="userSpaceOnUse">
              <stop offset="0.15" stopColor="#eadcc0" />
              <stop offset="1" stopColor="#fffdf8" />
            </radialGradient>
            <radialGradient id="sw-sheen" cx="32%" cy="24%" r="60%">
              <stop offset="0" stopColor="#fff" stopOpacity="0.38" />
              <stop offset="0.6" stopColor="#fff" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="sw-vignette" cx="50%" cy="50%" r="50%">
              <stop offset="0.72" stopColor="#000" stopOpacity="0" />
              <stop offset="1" stopColor="#000" stopOpacity="0.3" />
            </radialGradient>
            <radialGradient id="sw-hub" cx="40%" cy="35%" r="70%">
              <stop offset="0" stopColor="#2f5a45" />
              <stop offset="1" stopColor="#12241b" />
            </radialGradient>
          </defs>

          {/* Stand and base, behind the wheel */}
          <path d="M -46 140 L -98 238 L 98 238 L 46 140 Z" fill="url(#sw-stand)" stroke="#d4a94f" strokeWidth="2.5" strokeLinejoin="round" />
          <rect x="-72" y="194" width="144" height="30" rx="9" fill="#a4161a" stroke="#d4a94f" strokeWidth="2.5" />
          <text x="0" y="210" textAnchor="middle" dominantBaseline="middle" fontSize="13" fontWeight="700" letterSpacing="3" fill="#ffd166">
            RBS · 2026
          </text>
          <rect x="-132" y="234" width="264" height="18" rx="9" fill="url(#sw-rim)" stroke="#85601a" strokeWidth="2" />

          {/* Depth shadow, outer gold rim and the dark band carrying the bulbs */}
          <circle cy="7" r={R + 28} fill="#000" opacity="0.28" />
          <circle r={R + 28} fill="url(#sw-rim)" stroke="#85601a" strokeWidth="2" />
          <circle r={R + 21} fill="#12241b" stroke="#85601a" strokeWidth="1.5" />
          {Array.from({ length: RIM_BULBS }, (_, i) => {
            const a = (i / RIM_BULBS) * Math.PI * 2;
            const cx = r2(Math.sin(a) * (R + 14.5));
            const cy = r2(-Math.cos(a) * (R + 14.5));
            return (
              <g key={i}>
                <circle cx={cx} cy={cy} r="4.4" fill={BULB_COLORS[i % BULB_COLORS.length]} className="bulb fx" style={{ "--d": `${(i % 6) * 0.3}s`, "--dc": `${r2(i * 0.053)}s` } as React.CSSProperties} />
                <circle cx={r2(cx - 1.3)} cy={r2(cy - 1.3)} r="1.3" fill="#fff" opacity="0.8" />
              </g>
            );
          })}

          {/* The rotating face */}
          <g
            ref={faceRef}
            onTransitionEnd={(e) => {
              // Only the long spin lands (not the wind-up or the spring back).
              if (e.target === e.currentTarget && e.elapsedTime * 1000 >= SPIN_MS - 100) land();
            }}
            style={{ transform: `rotate(${rotation}deg)`, transition }}
          >
            {/* Candy-cane ring */}
            <circle r={STRIPE_R} fill="none" stroke="#fffdf8" strokeWidth="7" />
            <circle r={STRIPE_R} fill="none" stroke="#c8282d" strokeWidth="7" strokeDasharray={`${STRIPE_DASH} ${STRIPE_DASH}`} />

            {segments.map((name, i) => {
              const color = colorFor(i, segments.length);
              return (
                <g key={`${name}-${i}`} transform={`rotate(${r2(i * sweep)})`}>
                  <path d={wedgePath(sweep)} fill={color.fill} stroke="#d4a94f" strokeWidth="1.5" strokeLinejoin="round" />
                  {/* A small snowflake near the rim */}
                  <g transform={`translate(0 ${-(R - 13)})`} stroke={color.mark} strokeWidth="1.4" strokeLinecap="round" opacity="0.9">
                    <line y1="-5" y2="5" />
                    <line y1="-5" y2="5" transform="rotate(60)" />
                    <line y1="-5" y2="5" transform="rotate(120)" />
                  </g>
                  <text
                    transform={`translate(0 ${-R * 0.56}) rotate(-90)`}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize={fontSize}
                    fontWeight="700"
                    fill={color.text}
                  >
                    {short(name)}
                  </text>
                </g>
              );
            })}

            {/* Pegs on the slice borders */}
            {segments.length > 1 &&
              segments.map((_, i) => (
                <g key={i} transform={`rotate(${r2(i * sweep + sweep / 2)})`}>
                  <circle cy={-(R - 3)} r="3.4" fill="#f3d98f" stroke="#85601a" strokeWidth="1.2" />
                </g>
              ))}

            {winner >= 0 && phase === "landed" && (
              <path d={wedgePath(sweep)} transform={`rotate(${r2(winner * sweep)})`} fill="#fff8dc" opacity="0" className="win-glow" />
            )}
          </g>

          {/* Glassy light and edge shade (they don't turn) */}
          <circle r={R} fill="url(#sw-vignette)" pointerEvents="none" />
          <circle r={R} fill="url(#sw-sheen)" pointerEvents="none" />
          <circle r={R} fill="none" stroke="#85601a" strokeWidth="2" />

          {/* Hub */}
          <circle r="46" fill="url(#sw-rim)" stroke="#85601a" strokeWidth="2" />
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i / 12) * Math.PI * 2;
            return <circle key={i} cx={r2(Math.sin(a) * 41)} cy={r2(-Math.cos(a) * 41)} r="1.8" fill="#85601a" opacity="0.7" />;
          })}
          <circle r="35" fill="url(#sw-hub)" stroke="#fff4d6" strokeOpacity="0.4" strokeWidth="1.5" />
        </svg>

        <div aria-hidden className="pointer-events-none absolute left-1/2 w-[14%] -translate-x-1/2 -translate-y-1/2" style={{ top: CENTER_Y }}>
          <TreeLogo className="w-full" />
        </div>

        {phase === "landed" && (
          <div aria-hidden className="pointer-events-none absolute left-1/2 aspect-square w-[115%] -translate-x-1/2 -translate-y-1/2" style={{ top: CENTER_Y }}>
            <div className="wheel-flash size-full rounded-full" />
          </div>
        )}
        {phase === "landed" && <Confetti count={36} originY={CENTER_Y} />}
      </div>

      <Button
        type="button"
        size="lg"
        onClick={onSpin}
        disabled={pending || phase !== "idle" || Boolean(child)}
        className="relative min-w-60 overflow-hidden text-xl ring-4 ring-gold/40"
      >
        {phase === "idle" && !pending && <span aria-hidden className="glint fx pointer-events-none absolute inset-y-0 left-0 w-1/3" />}
        <Sparkles className="size-5" aria-hidden />
        {phase === "landed" ? "Ho ho ho…" : phase === "spinning" ? "Spinning…" : pending ? "Asking the elves…" : "Spin the wheel"}
      </Button>
      <p aria-live="polite" className="sr-only">
        {phase === "spinning" ? "The wheel is spinning." : phase === "landed" ? "The wheel has stopped." : ""}
      </p>
      {error && (
        <div className="rounded-xl bg-paper px-4 py-1">
          <FormMessage error={error} />
        </div>
      )}
      <p className="max-w-md text-center text-sm text-cream/70">
        One spin each. Your Child was chosen fairly when names were drawn. The wheel can&apos;t land on you, and coming back
        later always shows the same person.
      </p>
    </div>
  );
}
