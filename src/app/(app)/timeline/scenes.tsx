import { Gift, Lock, Mail, Star } from "lucide-react";
import { Snowfall } from "@/components/festive/effects";

// Illustrations for the timeline page. They are plain server-rendered markup:
// all motion comes from timeline.css, which maps the --p / --q progress values
// (set by <ScrollStory>) onto transforms and opacity.
//
// Trig output is rounded so server and browser render identical SVG.

export type SceneKind = "wishlist" | "registration" | "draw" | "exchange" | "dinner" | "reveal";

const r2 = (n: number) => Math.round(n * 100) / 100;
const rad = (deg: number) => (deg * Math.PI) / 180;
/** Point at `deg` (0 = straight up, clockwise) and radius `r` around (cx, cy). */
const polar = (cx: number, cy: number, r: number, deg: number) => [r2(cx + r * Math.sin(rad(deg))), r2(cy - r * Math.cos(rad(deg)))] as const;

function starPath(cx: number, cy: number, outer: number, inner: number): string {
  const pts = Array.from({ length: 10 }, (_, i) => polar(cx, cy, i % 2 ? inner : outer, i * 36).join(" "));
  return `M${pts.join(" L")} Z`;
}

const vars = (v: Record<string, string | number>) => v as React.CSSProperties;

function Panel({ tone = "pine", children }: { tone?: "pine" | "night" | "warm"; children: React.ReactNode }) {
  const bg = {
    pine: "from-pine-deep via-pine to-pine-light",
    night: "from-[#0b1a13] via-pine-deep to-pine",
    warm: "from-santa-dark via-santa to-[#c0392b]",
  }[tone];
  return (
    <div className={`tl-panel relative isolate aspect-[4/3] w-full overflow-hidden rounded-[1.75rem] bg-gradient-to-b ${bg} shadow-[var(--shadow-lift)]`}>
      <Snowfall count={14} />
      <div aria-hidden className="absolute -right-16 -bottom-16 -z-10 size-48 rounded-full bg-gold/20 blur-3xl" />
      {children}
    </div>
  );
}

// ------------------------------------------------------------ wishlists open: a letter to Santa unrolls

function WishlistScene() {
  return (
    <Panel>
      <svg viewBox="0 0 240 180" className="absolute inset-0 size-full">
        <rect x="66" y="30" width="108" height="122" rx="3" fill="#fff4d6" className="tl-unroll" />
        <text x="80" y="52" fontSize="15" fill="#a4161a" className="tl-heading font-script">
          Dear Santa,
        </text>
        {[66, 82, 98, 114, 130].map((y, i) => (
          <g key={y} style={vars({ "--i": i })}>
            <path d={starPath(80, y, 3.4, 1.5)} fill={i % 2 ? "#1f3a2e" : "#d4a94f"} className="tl-bullet" />
            <rect x="88" y={y - 1.5} width={i === 4 ? 46 : 72} height="3" rx="1.5" fill="#6b5d50" opacity="0.55" className="tl-write" />
          </g>
        ))}
        {/* Rollers: the top one stays, the bottom one travels down as the paper unrolls. */}
        <g className="tl-roller">
          <rect x="58" y="146" width="124" height="12" rx="6" fill="#b98a3a" />
          <circle cx="58" cy="152" r="5" fill="#85601a" />
          <circle cx="182" cy="152" r="5" fill="#85601a" />
        </g>
        <rect x="58" y="22" width="124" height="12" rx="6" fill="#d4a94f" />
        <circle cx="58" cy="28" r="5" fill="#85601a" />
        <circle cx="182" cy="28" r="5" fill="#85601a" />
        {/* Quill */}
        <g className="tl-quill">
          <path d="M172 58 Q 196 30 214 24 Q 204 48 176 64 Z" fill="#fffdf8" stroke="#d4a94f" strokeWidth="1.2" />
          <path d="M176 64 L 168 72" stroke="#2b2118" strokeWidth="2" strokeLinecap="round" />
        </g>
      </svg>
    </Panel>
  );
}

// ------------------------------------------------------------ registration closes: the wish book shuts

function RegistrationScene() {
  return (
    <Panel>
      {/* Wishes flying in before the cover closes */}
      {[
        { left: "16%", dx: "46cqw", rot: "-18deg" },
        { left: "44%", dx: "18cqw", rot: "10deg" },
        { left: "76%", dx: "-14cqw", rot: "22deg" },
      ].map((l, i) => (
        <span key={i} className="tl-letter absolute top-[8%] text-gold" style={vars({ left: l.left, "--i": i, "--dx": l.dx, "--rot": l.rot })}>
          <Mail className="size-6" strokeWidth={2.2} aria-hidden />
        </span>
      ))}
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="tl-book relative h-[58%] w-[72%]">
          <div className="tl-book-page absolute inset-y-0 left-1/2 w-1/2 rounded-r-lg" />
          <div className="tl-book-cover absolute inset-y-0 left-1/2 w-1/2">
            <div className="tl-face tl-face-front absolute inset-0 flex flex-col items-center justify-center gap-1 rounded-r-lg">
              <Star className="size-6 fill-gold text-gold" aria-hidden />
              <span className="font-script text-2xl leading-none text-gold">Wishes</span>
              <span className="text-[9px] font-bold tracking-[0.2em] text-gold/80 uppercase">2026</span>
            </div>
            <div className="tl-face tl-face-back tl-book-page absolute inset-0 rounded-l-lg" />
          </div>
          <div className="tl-book-strap absolute inset-y-0 left-[70%] w-[8%]" />
          <span className="tl-book-lock absolute top-1/2 left-[74%] inline-flex size-9 items-center justify-center rounded-full bg-gold text-santa-dark shadow-lg">
            <Lock className="size-4" strokeWidth={2.6} aria-hidden />
          </span>
        </div>
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------ names drawn: the wheel spins as you scroll

const WHEEL_R = 80;
const WEDGE_COLORS = [
  { fill: "#a4161a", text: "#fff" },
  { fill: "#1f3a2e", text: "#d4a94f" },
  { fill: "#d4a94f", text: "#2b2118" },
  { fill: "#fffdf8", text: "#a4161a" },
];

function wedge(i: number, n: number): string {
  const sweep = 360 / n;
  const [x1, y1] = polar(0, 0, WHEEL_R, i * sweep - sweep / 2);
  const [x2, y2] = polar(0, 0, WHEEL_R, i * sweep + sweep / 2);
  return `M0 0 L${x1} ${y1} A${WHEEL_R} ${WHEEL_R} 0 0 1 ${x2} ${y2} Z`;
}

function DrawScene() {
  const n = 8;
  return (
    <Panel tone="night">
      {[
        { dx: "-34cqw", dy: "-14cqw", rot: "-24deg" },
        { dx: "33cqw", dy: "-18cqw", rot: "18deg" },
        { dx: "-31cqw", dy: "16cqw", rot: "14deg" },
        { dx: "35cqw", dy: "12cqw", rot: "-16deg" },
      ].map((s, i) => (
        <span
          key={i}
          className="tl-slip absolute top-1/2 left-1/2 inline-flex h-7 w-12 items-center justify-center rounded-md bg-paper text-santa shadow-md"
          style={vars({ "--i": i, "--dx": s.dx, "--dy": s.dy, "--rot": s.rot })}
        >
          <Gift className="size-4" aria-hidden />
        </span>
      ))}
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="relative h-[78%] aspect-square">
          <div className="tl-wheel size-full">
            <svg viewBox="-100 -100 200 200" className="size-full drop-shadow-[0_14px_22px_rgba(0,0,0,0.35)]">
              <circle r={WHEEL_R + 12} fill="#d4a94f" />
              <circle r={WHEEL_R + 12} fill="none" stroke="#85601a" strokeWidth="2" />
              {Array.from({ length: 16 }, (_, i) => {
                const [cx, cy] = polar(0, 0, WHEEL_R + 6, i * 22.5);
                return (
                  <circle
                    key={i}
                    cx={cx}
                    cy={cy}
                    r="3"
                    fill={i % 2 ? "#fff4d6" : "#ff5a5f"}
                    className="bulb fx"
                    style={vars({ "--d": `${(i % 5) * 0.35}s` })}
                  />
                );
              })}
              {Array.from({ length: n }, (_, i) => {
                const c = WEDGE_COLORS[i % WEDGE_COLORS.length];
                const [tx, ty] = polar(0, 0, WHEEL_R * 0.62, i * (360 / n));
                return (
                  <g key={i}>
                    <path d={wedge(i, n)} fill={c.fill} stroke="#d4a94f" strokeWidth="1.5" />
                    <text x={tx} y={ty} textAnchor="middle" dominantBaseline="central" fontSize="20" fontWeight="700" fill={c.text}>
                      ?
                    </text>
                  </g>
                );
              })}
              <circle r="18" fill="#fffdf8" stroke="#d4a94f" strokeWidth="4" />
              <path d={starPath(0, 0, 10, 4.2)} fill="#d4a94f" />
            </svg>
          </div>
          {/* Pointer (doesn't turn) */}
          <svg viewBox="0 0 34 40" className="absolute -top-3 left-1/2 w-7 -translate-x-1/2" aria-hidden>
            <path d="M17 38 L3 8 Q17 -4 31 8 Z" fill="#a4161a" stroke="#d4a94f" strokeWidth="2.5" strokeLinejoin="round" />
            <circle cx="17" cy="12" r="4" fill="#d4a94f" />
          </svg>
        </div>
      </div>
    </Panel>
  );
}

// ------------------------------------------------------------ gift exchange: Santa sets presents under the tree

const GIFTS = [
  { x: 44, y: 134, w: 22, h: 18, box: "#a4161a", ribbon: "#d4a94f", dx: "117px", dy: "-47px" },
  { x: 92, y: 130, w: 26, h: 22, box: "#d4a94f", ribbon: "#a4161a", dx: "67px", dy: "-45px" },
  { x: 70, y: 140, w: 18, h: 14, box: "#6aa6e8", ribbon: "#fffdf8", dx: "93px", dy: "-51px" },
];

function ExchangeScene() {
  return (
    <Panel tone="night">
      <svg viewBox="0 0 260 180" className="absolute inset-0 size-full">
        <path d="M0 150 Q 130 134 260 150 L260 180 L0 180 Z" fill="#fffdf8" opacity="0.95" />
        {/* Tree */}
        <rect x="74" y="126" width="12" height="18" rx="2" fill="#7d5131" />
        <path d="M80 76 L34 132 Q80 138 126 132 Z" fill="#245a40" />
        <path d="M80 54 L42 104 Q80 110 118 104 Z" fill="#2f6a4c" />
        <path d="M80 34 L52 78 Q80 83 108 78 Z" fill="#3f7a5a" />
        {[
          [66, 70, "#ff5a5f"],
          [92, 66, "#ffd166"],
          [58, 96, "#7ee2b8"],
          [100, 94, "#ff5a5f"],
          [80, 88, "#fff4d6"],
          [50, 124, "#ffd166"],
          [76, 118, "#ff5a5f"],
          [108, 122, "#7ee2b8"],
        ].map(([cx, cy, fill], i) => (
          <circle key={i} cx={cx} cy={cy} r="3" fill={fill as string} className="bulb fx" style={vars({ "--d": `${(i * 0.4) % 2}s` })} />
        ))}
        <path d={starPath(80, 30, 9, 3.8)} fill="#ffd166" className="star-glow fx" />

        {/* Presents arc from Santa's mitten to their spot */}
        {GIFTS.map((g, i) => (
          <g key={i} className="tl-gift" style={vars({ "--i": i, "--dx": g.dx, "--dy": g.dy })}>
            <rect x={g.x} y={g.y} width={g.w} height={g.h} rx="2" fill={g.box} />
            <rect x={g.x + g.w / 2 - 2} y={g.y} width="4" height={g.h} fill={g.ribbon} />
            <ellipse cx={g.x + g.w / 2 - 4} cy={g.y - 2} rx="4" ry="2.6" fill={g.ribbon} />
            <ellipse cx={g.x + g.w / 2 + 4} cy={g.y - 2} rx="4" ry="2.6" fill={g.ribbon} />
          </g>
        ))}

        {/* Santa */}
        <g className="tl-santa">
          <path d="M222 150 Q 204 150 210 118 Q 214 104 228 106 Q 244 104 246 120 Q 250 150 232 150 Z" fill="#8b5a33" />
          <path d="M218 108 Q 228 100 238 108" stroke="#d4a94f" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M178 150 Q 176 112 196 104 Q 216 112 214 150 Z" fill="#a4161a" />
          <rect x="176" y="143" width="40" height="8" rx="4" fill="#fffdf8" />
          <rect x="178" y="126" width="36" height="6" fill="#2b2118" />
          <rect x="192" y="125" width="8" height="8" rx="1.5" fill="none" stroke="#d4a94f" strokeWidth="2" />
          <circle cx="196" cy="88" r="12" fill="#f2c9a0" />
          <path d="M184 89 Q 185 110 196 112 Q 207 110 208 89 Q 196 97 184 89 Z" fill="#fffdf8" />
          <circle cx="192" cy="86" r="1.4" fill="#2b2118" />
          <circle cx="200" cy="86" r="1.4" fill="#2b2118" />
          <circle cx="189" cy="90" r="2" fill="#e8907e" opacity="0.7" />
          <path d="M184 78 L208 78 L176 60 Z" fill="#a4161a" />
          <rect x="182" y="75" width="28" height="7" rx="3.5" fill="#fffdf8" />
          <circle cx="175" cy="60" r="4" fill="#fffdf8" />
          <g className="tl-arm">
            <path d="M190 112 L174 98" stroke="#a4161a" strokeWidth="9" strokeLinecap="round" />
            <circle cx="172" cy="96" r="5.5" fill="#1f3a2e" />
          </g>
        </g>
      </svg>
    </Panel>
  );
}

// ------------------------------------------------------------ team dinner: cloches lift, candles flicker

function DinnerScene() {
  const plates = [60, 130, 200];
  return (
    <Panel tone="warm">
      <svg viewBox="0 0 260 180" className="absolute inset-0 size-full">
        {/* Garland */}
        <path d="M0 16 Q 32 40 65 16 Q 97 40 130 16 Q 162 40 195 16 Q 227 40 260 16" stroke="#1f3a2e" strokeWidth="6" fill="none" strokeLinecap="round" />
        {[32, 97, 162, 227].map((x, i) => (
          <circle key={x} cx={x} cy="28" r="4" fill={i % 2 ? "#ffd166" : "#7ee2b8"} className="bulb fx" style={vars({ "--d": `${i * 0.5}s` })} />
        ))}
        {/* Table */}
        <path d="M18 112 L242 112 L254 166 L6 166 Z" fill="#fffdf8" />
        <path d="M112 112 L148 112 L156 166 L104 166 Z" fill="#1f3a2e" opacity="0.9" />
        <path d="M6 166 L254 166 L254 172 L6 172 Z" fill="#d4a94f" opacity="0.8" />
        {/* Candles */}
        {[95, 165].map((x, i) => (
          <g key={x}>
            <rect x={x - 3} y="96" width="6" height="24" rx="1.5" fill="#fff4d6" />
            <ellipse cx={x} cy="90" rx="3.4" ry="6.5" fill="#ffd166" className="tl-flame fx" style={vars({ "--d": `${i * 0.23}s` })} />
            <ellipse cx={x} cy="91.5" rx="1.4" ry="3" fill="#fffdf8" />
          </g>
        ))}
        {/* Plates, food, steam and cloches */}
        {plates.map((x, i) => (
          <g key={x}>
            <ellipse cx={x} cy="134" rx="27" ry="9" fill="#ffffff" stroke="#d4a94f" strokeWidth="1.5" />
            <ellipse cx={x} cy="132" rx="15" ry="5" fill={["#c46a2b", "#b5452a", "#d99a3a"][i]} />
            <circle cx={x - 5} cy="130" r="1.6" fill="#4fb286" />
            <circle cx={x + 6} cy="131" r="1.6" fill="#4fb286" />
            <g className="tl-steam" style={vars({ "--i": i })}>
              <path d={`M${x - 6} 122 q -4 -7 0 -13 q 4 -6 0 -12`} stroke="#fffdf8" strokeWidth="2" fill="none" strokeLinecap="round" className="tl-waft fx" />
              <path d={`M${x + 5} 122 q -4 -7 0 -13 q 4 -6 0 -12`} stroke="#fffdf8" strokeWidth="2" fill="none" strokeLinecap="round" className="tl-waft fx" style={vars({ "--d": "0.8s" })} />
            </g>
            <g className="tl-cloche" style={vars({ "--i": i })}>
              <path d={`M${x - 24} 133 Q ${x - 24} 104 ${x} 102 Q ${x + 24} 104 ${x + 24} 133 Z`} fill="#d9dde3" />
              <path d={`M${x - 16} 126 Q ${x - 15} 110 ${x - 4} 107`} stroke="#ffffff" strokeWidth="3" fill="none" strokeLinecap="round" opacity="0.8" />
              <rect x={x - 26} y="131" width="52" height="4" rx="2" fill="#aeb4bd" />
              <circle cx={x} cy="99" r="3.6" fill="#aeb4bd" />
            </g>
          </g>
        ))}
      </svg>
    </Panel>
  );
}

// ------------------------------------------------------------ big reveal: curtains part, the gift opens

function RevealScene() {
  const rays = Array.from({ length: 12 }, (_, i) => {
    const [x1, y1] = polar(130, 100, 220, i * 30 - 6);
    const [x2, y2] = polar(130, 100, 220, i * 30 + 6);
    return `M130 100 L${x1} ${y1} L${x2} ${y2} Z`;
  });
  const sparks = [
    [62, 60],
    [196, 52],
    [48, 120],
    [212, 118],
    [96, 34],
    [168, 30],
  ];
  return (
    <Panel tone="night">
      <svg viewBox="0 0 260 180" className="absolute inset-0 size-full">
        <g className="tl-rays-wrap">
          <g className="tl-rays fx">
            {rays.map((d, i) => (
              <path key={i} d={d} fill="#ffd166" opacity={i % 2 ? 0.1 : 0.18} />
            ))}
          </g>
        </g>
        {sparks.map(([x, y], i) => (
          <g key={i} className="tl-spark" style={vars({ "--i": i })}>
            <path
              d={`M${x} ${y - 7} L${x + 2} ${y - 2} L${x + 7} ${y} L${x + 2} ${y + 2} L${x} ${y + 7} L${x - 2} ${y + 2} L${x - 7} ${y} L${x - 2} ${y - 2} Z`}
              fill="#fff4d6"
              className="tl-twinkle fx"
              style={vars({ "--d": `${(i * 0.37) % 1.6}s` })}
            />
          </g>
        ))}
        <path d={starPath(130, 96, 16, 6.8)} fill="#ffd166" className="tl-rise-star" />
        {/* Gift box */}
        <rect x="100" y="104" width="60" height="46" rx="3" fill="#a4161a" />
        <rect x="126" y="104" width="8" height="46" fill="#d4a94f" />
        <g className="tl-lid">
          <rect x="94" y="92" width="72" height="14" rx="3" fill="#c0262b" />
          <rect x="126" y="92" width="8" height="14" fill="#d4a94f" />
          <ellipse cx="121" cy="88" rx="8" ry="5" fill="none" stroke="#d4a94f" strokeWidth="3.5" />
          <ellipse cx="139" cy="88" rx="8" ry="5" fill="none" stroke="#d4a94f" strokeWidth="3.5" />
        </g>
        {/* Curtains */}
        <g className="tl-curtain tl-curtain-l">
          <rect x="-4" y="0" width="134" height="180" fill="#7f1013" />
          {[14, 40, 66, 92, 118].map((x) => (
            <rect key={x} x={x} y="0" width="9" height="180" fill="#a4161a" opacity="0.6" />
          ))}
          <rect x="124" y="0" width="6" height="180" fill="#d4a94f" />
        </g>
        <g className="tl-curtain tl-curtain-r">
          <rect x="130" y="0" width="134" height="180" fill="#7f1013" />
          {[138, 164, 190, 216, 242].map((x) => (
            <rect key={x} x={x} y="0" width="9" height="180" fill="#a4161a" opacity="0.6" />
          ))}
          <rect x="130" y="0" width="6" height="180" fill="#d4a94f" />
        </g>
        {/* Valance */}
        <path d="M0 0 L260 0 L260 14 Q 238 28 216 14 Q 195 28 173 14 Q 151 28 130 14 Q 108 28 87 14 Q 65 28 43 14 Q 22 28 0 14 Z" fill="#a4161a" />
        <path d="M0 14 Q 22 28 43 14 Q 65 28 87 14 Q 108 28 130 14 Q 151 28 173 14 Q 195 28 216 14 Q 238 28 260 14" stroke="#d4a94f" strokeWidth="2.5" fill="none" />
      </svg>
    </Panel>
  );
}

export function SceneArt({ kind }: { kind: SceneKind }) {
  switch (kind) {
    case "wishlist":
      return <WishlistScene />;
    case "registration":
      return <RegistrationScene />;
    case "draw":
      return <DrawScene />;
    case "exchange":
      return <ExchangeScene />;
    case "dinner":
      return <DinnerScene />;
    case "reveal":
      return <RevealScene />;
  }
}
