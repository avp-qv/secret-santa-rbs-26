"use client";

import { useId, useState, type KeyboardEvent } from "react";

type Point = { x: number; y: number };

const quad = (a: Point, c: Point, b: Point, t: number): Point => ({
  x: (1 - t) ** 2 * a.x + 2 * (1 - t) * t * c.x + t ** 2 * b.x,
  y: (1 - t) ** 2 * a.y + 2 * (1 - t) * t * c.y + t ** 2 * b.y,
});

// Gold garlands draped across the tiers; the lights sit along them.
const GARLANDS: [Point, Point, Point, number][] = [
  [{ x: 128, y: 112 }, { x: 160, y: 128 }, { x: 194, y: 108 }, 5],
  [{ x: 104, y: 166 }, { x: 160, y: 192 }, { x: 214, y: 160 }, 7],
  [{ x: 84, y: 228 }, { x: 160, y: 262 }, { x: 238, y: 222 }, 9],
  [{ x: 66, y: 292 }, { x: 160, y: 332 }, { x: 256, y: 286 }, 11],
];
const LIGHT_COLORS = ["#ff5a5f", "#ffd166", "#7ee2b8", "#fff4d6", "#7cb8ff"];

const LIGHTS = GARLANDS.flatMap(([a, c, b, n], g) =>
  Array.from({ length: n }, (_, i) => ({ ...quad(a, c, b, (i + 0.5) / n), g, i })),
).map((p, k) => ({ ...p, color: LIGHT_COLORS[k % LIGHT_COLORS.length], k }));

const ORNAMENTS = [
  { x: 146, y: 140, r: 7, fill: "#c81d25" },
  { x: 182, y: 150, r: 6, fill: "#e2b04a" },
  { x: 120, y: 200, r: 8, fill: "#e2b04a" },
  { x: 196, y: 210, r: 8, fill: "#c81d25" },
  { x: 160, y: 228, r: 7, fill: "#f7f3e8" },
  { x: 100, y: 262, r: 8, fill: "#c81d25" },
  { x: 222, y: 270, r: 9, fill: "#e2b04a" },
  { x: 140, y: 296, r: 9, fill: "#f7f3e8" },
  { x: 188, y: 302, r: 8, fill: "#c81d25" },
];

const PRESENTS = [
  { x: 52, w: 54, h: 40, box: "#a4161a", ribbon: "#e2b04a", says: "No peeking!" },
  { x: 214, w: 50, h: 34, box: "#2f5a45", ribbon: "#fff4d6", says: "Ho ho ho!" },
  { x: 112, w: 40, h: 28, box: "#e2b04a", ribbon: "#a4161a", says: "Shake, shake…" },
];

const MODES = ["twinkle", "chase", "steady"] as const;
type Mode = (typeof MODES)[number];
const MODE_LABEL: Record<Mode, string> = { twinkle: "Twinkle", chase: "Chase", steady: "Steady glow" };

/** True (and the default prevented) for the keys that activate a button. */
function isActivation(e: KeyboardEvent): boolean {
  if (e.key !== "Enter" && e.key !== " ") return false;
  e.preventDefault();
  return true;
}

// Keys for transient sparkles and bubbles (only ever bumped in event handlers).
let seq = 0;

/** A decorated tree with twinkling lights. Tap the star, the baubles and the presents. */
export function ChristmasTree({ className = "" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const [mode, setMode] = useState<Mode>("twinkle");
  const [bursts, setBursts] = useState<number[]>([]);
  const [bubble, setBubble] = useState<{ text: string; x: number; key: number } | null>(null);

  function starClick() {
    const key = ++seq;
    setBursts((b) => [...b, key]);
    setTimeout(() => setBursts((b) => b.filter((k) => k !== key)), 900);
    setMode((m) => MODES[(MODES.indexOf(m) + 1) % MODES.length]);
  }

  function restart(el: Element, cls: string) {
    el.classList.remove(cls);
    // Force a reflow so the animation can play again on repeated taps.
    void (el as HTMLElement).getBoundingClientRect();
    el.classList.add(cls);
  }

  function presentClick(el: Element, p: (typeof PRESENTS)[number]) {
    restart(el, "wiggling");
    const key = ++seq;
    setBubble({ text: p.says, x: p.x + p.w / 2, key });
    setTimeout(() => setBubble((b) => (b?.key === key ? null : b)), 1600);
  }

  return (
    <div className={`relative select-none ${className}`} data-lights={mode}>
      <svg viewBox="0 0 320 400" role="img" aria-label="A decorated Christmas tree with twinkling lights" className="h-auto w-full overflow-visible">
        <defs>
          <linearGradient id={`${id}-pine`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#3f7a5a" />
            <stop offset="1" stopColor="#1c4a33" />
          </linearGradient>
          <linearGradient id={`${id}-pine-dark`} x1="0" x2="1">
            <stop offset="0" stopColor="#173d2a" stopOpacity="0.55" />
            <stop offset="0.5" stopColor="#173d2a" stopOpacity="0" />
          </linearGradient>
          <radialGradient id={`${id}-bauble`} cx="0.35" cy="0.35" r="0.7">
            <stop offset="0" stopColor="#fff" stopOpacity="0.85" />
            <stop offset="0.25" stopColor="#fff" stopOpacity="0" />
          </radialGradient>
          <filter id={`${id}-glow`} x="-100%" y="-100%" width="300%" height="300%">
            <feGaussianBlur stdDeviation="2.4" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Snowy ground */}
        <ellipse cx="160" cy="372" rx="150" ry="18" fill="#ffffff" opacity="0.9" />
        <ellipse cx="160" cy="368" rx="110" ry="10" fill="#eef3f0" />

        {/* Trunk */}
        <rect x="146" y="330" width="28" height="36" rx="4" fill="#6b4226" />
        <rect x="146" y="330" width="10" height="36" rx="3" fill="#7d5131" />

        {/* Tiers, bottom to top, each with a soft curved hem and a dusting of snow */}
        {[
          { top: 196, l: 36, r: 284, y: 336 },
          { top: 146, l: 58, r: 262, y: 272 },
          { top: 96, l: 82, r: 238, y: 206 },
          { top: 54, l: 108, r: 212, y: 142 },
        ].map((t, i) => (
          <g key={i}>
            <path d={`M160 ${t.top} L${t.l} ${t.y} Q160 ${t.y + 22} ${t.r} ${t.y} Z`} fill={`url(#${id}-pine)`} />
            <path d={`M160 ${t.top} L${t.l} ${t.y} Q160 ${t.y + 22} ${t.r} ${t.y} Z`} fill={`url(#${id}-pine-dark)`} />
            <path
              d={`M${t.l + 6} ${t.y - 2} Q160 ${t.y + 16} ${t.r - 6} ${t.y - 2}`}
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.85"
              strokeWidth="4"
              strokeLinecap="round"
            />
          </g>
        ))}

        {/* Garlands */}
        {GARLANDS.map(([a, c, b], i) => (
          <path key={i} d={`M${a.x} ${a.y} Q${c.x} ${c.y} ${b.x} ${b.y}`} fill="none" stroke="#e2b04a" strokeWidth="2.2" strokeDasharray="1 5" strokeLinecap="round" />
        ))}

        {/* Baubles (tap to swing) */}
        {ORNAMENTS.map((o, i) => (
          <g key={i} className="ornament" onClick={(e) => restart(e.currentTarget, "swinging")}>
            <line x1={o.x} y1={o.y - o.r - 6} x2={o.x} y2={o.y - o.r} stroke="#c9a14a" strokeWidth="1.2" />
            <rect x={o.x - 2.5} y={o.y - o.r - 2.5} width="5" height="3" rx="1" fill="#c9a14a" />
            <circle cx={o.x} cy={o.y} r={o.r} fill={o.fill} />
            <circle cx={o.x} cy={o.y} r={o.r} fill={`url(#${id}-bauble)`} />
          </g>
        ))}

        {/* Lights */}
        <g filter={`url(#${id}-glow)`}>
          {LIGHTS.map((l) => (
            <circle
              key={l.k}
              cx={l.x}
              cy={l.y + 2}
              r="3.4"
              fill={l.color}
              className="bulb fx"
              style={
                {
                  "--d": `${(l.k * 0.53) % 2.2}s`,
                  "--dc": `${l.k * 0.07}s`,
                  "--t": `${1.3 + ((l.k * 3) % 9) / 10}s`,
                } as React.CSSProperties
              }
            />
          ))}
        </g>

        {/* Presents (tap or press Enter) */}
        {PRESENTS.map((p, i) => {
          const y = 366 - p.h;
          return (
            <g
              key={i}
              className="present"
              role="button"
              tabIndex={0}
              aria-label="Shake a present"
              onClick={(e) => presentClick(e.currentTarget, p)}
              onKeyDown={(e) => isActivation(e) && presentClick(e.currentTarget, p)}
            >
              <rect x={p.x} y={y} width={p.w} height={p.h} rx="3" fill={p.box} />
              <rect x={p.x + p.w / 2 - 4} y={y} width="8" height={p.h} fill={p.ribbon} />
              <g className="lid">
                <rect x={p.x - 3} y={y - 8} width={p.w + 6} height="10" rx="2" fill={p.box} />
                <rect x={p.x - 3} y={y - 8} width={p.w + 6} height="10" rx="2" fill="#000" opacity="0.12" />
                <rect x={p.x + p.w / 2 - 4} y={y - 8} width="8" height="10" fill={p.ribbon} />
                <ellipse cx={p.x + p.w / 2 - 8} cy={y - 11} rx="8" ry="5" fill="none" stroke={p.ribbon} strokeWidth="3" />
                <ellipse cx={p.x + p.w / 2 + 8} cy={y - 11} rx="8" ry="5" fill="none" stroke={p.ribbon} strokeWidth="3" />
              </g>
            </g>
          );
        })}

        {/* Star (tap to change the lights) */}
        <g
          role="button"
          tabIndex={0}
          aria-label={`Tap the star to change the lights (now: ${MODE_LABEL[mode]})`}
          className="cursor-pointer"
          onClick={starClick}
          onKeyDown={(e) => isActivation(e) && starClick()}
        >
          <circle cx="160" cy="40" r="26" fill="transparent" />
          <path
            className="star-glow fx"
            d="M160 14 L167.5 31.5 L186 33 L172 45 L176.5 63 L160 53.5 L143.5 63 L148 45 L134 33 L152.5 31.5 Z"
            fill="#ffd166"
            stroke="#e2a72e"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </g>
      </svg>

      {/* Sparkle bursts from the star */}
      {bursts.map((key) => (
        <span key={key} aria-hidden className="pointer-events-none absolute" style={{ left: "50%", top: "10%" }}>
          {Array.from({ length: 10 }, (_, i) => {
            const angle = (i / 10) * Math.PI * 2;
            return (
              <span
                key={i}
                className="sparkle absolute block size-2 rounded-full"
                style={
                  {
                    background: i % 2 ? "#ffd166" : "#fff4d6",
                    boxShadow: "0 0 8px #ffd166",
                    "--dx": `${Math.cos(angle) * 48}px`,
                    "--dy": `${Math.sin(angle) * 48}px`,
                  } as React.CSSProperties
                }
              />
            );
          })}
        </span>
      ))}

      {/* Present speech bubble */}
      {bubble && (
        <span
          key={bubble.key}
          className="pop pointer-events-none absolute -translate-x-1/2 rounded-full bg-paper px-3 py-1 text-sm font-semibold whitespace-nowrap text-santa shadow-[var(--shadow-soft)]"
          style={{ left: `${(bubble.x / 320) * 100}%`, top: "72%" }}
        >
          {bubble.text}
        </span>
      )}

      <p aria-live="polite" className="sr-only">
        Lights: {MODE_LABEL[mode]}
      </p>
    </div>
  );
}
