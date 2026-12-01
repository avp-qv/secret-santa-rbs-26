import { Snowfall } from "./effects";

// Santa's sleigh, piled with presents, flying over snowy hills behind two
// reindeer. Pure CSS animation (see "loader" in globals.css). It is progress
// feedback rather than decoration, so the lights switch does not pause it;
// reduced motion shows a still picture.

const STARS = [
  [28, 26, 1.4],
  [70, 14, 1],
  [118, 34, 1.2],
  [176, 18, 1.5],
  [214, 42, 1],
  [300, 16, 1.2],
  [338, 40, 1],
  [150, 56, 0.9],
];

const MESSAGES = ["Loading the sleigh…", "Checking the list twice…", "Waking the reindeer…"];

/** Hills drawn twice, side by side, so the strip can scroll without a seam. */
function Hills({ y, fill, className }: { y: number; fill: string; className: string }) {
  const hill = (x: number) => `M${x} ${y} Q${x + 45} ${y - 22} ${x + 90} ${y} T${x + 180} ${y} T${x + 270} ${y} T${x + 360} ${y} V200 H${x} Z`;
  return (
    <g className={className}>
      <path d={hill(0)} fill={fill} />
      <path d={hill(360)} fill={fill} />
    </g>
  );
}

function Reindeer({ x, y, nose, delay }: { x: number; y: number; nose: string; delay: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <g className="ld-deer" style={{ "--d": delay } as React.CSSProperties}>
        {/* legs: back pair swings behind, front pair reaches forward */}
        <g stroke="#6b4226" strokeWidth="3" strokeLinecap="round">
          <path className="ld-leg-b" d="M10 5 L1 15" />
          <path className="ld-leg-b ld-alt" d="M14 6 L6 16" />
          <path className="ld-leg-f" d="M30 5 L39 14" />
          <path className="ld-leg-f ld-alt" d="M26 6 L34 16" />
        </g>
        <ellipse cx="0" cy="-3" rx="4" ry="3" fill="#f7f3e8" />
        <ellipse cx="20" cy="0" rx="19" ry="8.5" fill="#8a5a33" />
        <ellipse cx="20" cy="3" rx="13" ry="4" fill="#a8774a" />
        {/* harness with a bell */}
        <path d="M30 -7 Q33 0 30 7" fill="none" stroke="#a4161a" strokeWidth="3" />
        <circle cx="31" cy="8" r="2" fill="#ffd166" />
        {/* neck and head */}
        <path d="M32 -3 Q38 -12 42 -18" fill="none" stroke="#8a5a33" strokeWidth="8" strokeLinecap="round" />
        <ellipse cx="46" cy="-21" rx="7.5" ry="5" fill="#8a5a33" />
        <ellipse cx="40" cy="-25" rx="3" ry="1.6" fill="#6b4226" transform="rotate(-30 40 -25)" />
        <circle cx="47" cy="-23" r="1" fill="#2b2118" />
        <circle cx="53.5" cy="-20" r="2.6" fill={nose} className={nose === "#ff3b3b" ? "ld-nose" : undefined} />
        <path
          d="M43 -26 L39 -37 M40.5 -33 L35.5 -35 M46 -26 L48 -38 M47.5 -34 L52.5 -36"
          fill="none"
          stroke="#c9a14a"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </g>
    </g>
  );
}

export function SantaLoader({ label = "Santa is on his way", className = "min-h-[40vh] px-4 py-8" }: { label?: string; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={`ld-root flex flex-col items-center justify-center gap-3 text-center ${className}`}>
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="relative isolate w-56 overflow-hidden rounded-3xl bg-gradient-to-b from-pine-deep via-pine to-pine-light shadow-[var(--shadow-soft)] ring-1 ring-gold/30">
        <Snowfall count={8} />
        <svg viewBox="0 0 360 200" className="relative block h-auto w-full">
          <defs>
            <radialGradient id="ld-moon-glow">
              <stop offset="0.45" stopColor="#fff4d6" stopOpacity="0.45" />
              <stop offset="1" stopColor="#fff4d6" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* moon and stars */}
          <circle cx="292" cy="46" r="40" fill="url(#ld-moon-glow)" />
          <circle cx="292" cy="46" r="20" fill="#fff4d6" />
          <circle cx="285" cy="40" r="3.5" fill="#efe2bd" />
          <circle cx="298" cy="54" r="2.5" fill="#efe2bd" />
          {STARS.map(([cx, cy, r], i) => (
            <circle key={i} cx={cx} cy={cy} r={r} fill="#fff4d6" className="ld-star" style={{ "--d": `${(i * 0.4) % 1.8}s` } as React.CSSProperties} />
          ))}

          {/* scrolling hills (far, then near) */}
          <Hills y={164} fill="#2f5a45" className="ld-far" />
          <Hills y={180} fill="#eef3f0" className="ld-near" />

          {/* the whole team bobs as it flies */}
          <g className="ld-team">
            {/* sparkle trail */}
            {[0, 1, 2, 3].map((i) => (
              <circle key={i} cx="54" cy={142 - i * 3} r={2.4 - i * 0.4} fill="#ffd166" className="ld-trail" style={{ "--d": `${i * 0.18}s` } as React.CSSProperties} />
            ))}

            {/* reins */}
            <path d="M160 92 Q196 104 226 96 Q246 92 258 90" fill="none" stroke="#6b4226" strokeWidth="1.4" />

            <Reindeer x={218} y={98} nose="#4a2c18" delay="0.15s" />
            <Reindeer x={268} y={84} nose="#ff3b3b" delay="0s" />

            {/* presents piled in the back */}
            <rect x="74" y="78" width="26" height="22" rx="2.5" fill="#2f5a45" />
            <rect x="85" y="78" width="4" height="22" fill="#fff4d6" />
            <rect x="99" y="84" width="20" height="16" rx="2" fill="#e2b04a" />
            <rect x="107" y="84" width="4" height="16" fill="#a4161a" />
            <g transform="rotate(-9 92 70)">
              <rect x="82" y="62" width="20" height="17" rx="2" fill="#c81d25" />
              <rect x="90" y="62" width="4" height="17" fill="#ffd166" />
              <ellipse cx="88" cy="59" rx="5" ry="3" fill="none" stroke="#ffd166" strokeWidth="2.2" />
              <ellipse cx="96" cy="59" rx="5" ry="3" fill="none" stroke="#ffd166" strokeWidth="2.2" />
            </g>

            {/* Santa */}
            <path d="M120 102 Q119 78 135 75 Q151 78 151 102 Z" fill="#c81d25" />
            <rect x="120" y="93" width="31" height="5" fill="#2b2118" />
            <rect x="132" y="92" width="7" height="7" rx="1" fill="none" stroke="#ffd166" strokeWidth="1.6" />
            <path d="M146 82 Q154 86 160 90" fill="none" stroke="#c81d25" strokeWidth="6" strokeLinecap="round" />
            <circle cx="161" cy="91" r="3.6" fill="#2f5a45" />
            <circle cx="137" cy="66" r="8.5" fill="#f3c9a8" />
            <path d="M128 66 Q129 83 137 85 Q145 83 146 66 Q137 72 128 66 Z" fill="#ffffff" />
            <circle cx="141" cy="64" r="1.1" fill="#2b2118" />
            <circle cx="143" cy="68" r="2" fill="#f19a8a" opacity="0.7" />
            <path d="M128 61 L146 61 Q143 47 133 46 Q123 46 116 55 Z" fill="#c81d25" />
            <rect x="126" y="58.5" width="22" height="5.5" rx="2.75" fill="#ffffff" />
            <circle cx="116" cy="55.5" r="3.8" fill="#ffffff" />

            {/* the sleigh */}
            <path d="M68 118 Q64 98 84 98 L150 98 Q166 98 170 82 Q176 98 168 114 Q160 134 128 134 L92 134 Q70 134 68 118 Z" fill="#a4161a" />
            <path d="M68 118 Q64 98 84 98 L150 98 Q166 98 170 82 Q176 98 168 114 Q160 134 128 134 L92 134 Q70 134 68 118 Z" fill="#000" opacity="0.08" transform="translate(0 6)" />
            <path d="M74 122 Q110 130 162 112" fill="none" stroke="#ffd166" strokeWidth="2.5" strokeLinecap="round" />
            <path
              d="M90 134 V146 M140 134 V146 M60 140 Q58 147 66 147 L162 147 Q182 147 184 132"
              fill="none"
              stroke="#d4a94f"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </g>
        </svg>
      </div>

      <div>
        <p className="font-script text-2xl leading-none text-pine">{label}</p>
        <p aria-hidden className="ld-messages relative mt-1.5 h-5 text-xs font-semibold text-muted">
          {MESSAGES.map((m, i) => (
            <span key={m} className="ld-message absolute inset-x-0 whitespace-nowrap" style={{ "--i": i } as React.CSSProperties}>
              {m}
            </span>
          ))}
        </p>
      </div>
    </div>
  );
}
