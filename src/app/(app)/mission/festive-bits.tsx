// Small decorative pieces for the My Mission page (pure SVG/CSS, no state).

const r2 = (n: number) => Math.round(n * 100) / 100;

const CONFETTI_COLORS = ["#e0434a", "#f2c14e", "#4fb286", "#fff4d6", "#6aa6e8", "#d4a94f"];

/** A one-off burst of confetti. Only rendered in the browser, after a spin. */
export function Confetti({ count = 48, originY = "40%" }: { count?: number; originY?: string }) {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 z-20 overflow-visible">
      {Array.from({ length: count }, (_, i) => {
        const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.07;
        const dist = 130 + ((i * 37) % 110);
        const round = i % 3 === 0;
        return (
          <span
            key={i}
            className={`confetti absolute left-1/2 block ${round ? "size-2 rounded-full" : "h-3 w-1.5 rounded-[2px]"}`}
            style={
              {
                top: originY,
                background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                "--dx": `${r2(Math.cos(angle) * dist)}px`,
                "--dy": `${r2(Math.sin(angle) * dist * 0.75 - 40)}px`,
                "--r": `${(i % 2 ? 1 : -1) * (240 + ((i * 53) % 300))}deg`,
                "--t": `${1200 + ((i * 71) % 700)}ms`,
                "--d": `${(i % 6) * 25}ms`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}

/** A sprig of holly: two leaves and three berries. `flip` mirrors it. */
export function Holly({ className = "", flip = false }: { className?: string; flip?: boolean }) {
  return (
    <svg viewBox="0 0 48 40" aria-hidden className={className} style={flip ? { transform: "scaleX(-1)" } : undefined}>
      <path
        d="M24 22 C18 10 8 8 2 12 C6 14 5 18 9 19 C7 22 10 25 13 24 C13 28 18 28 24 22 Z"
        fill="#2f6a4c"
        stroke="#1f3a2e"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M24 22 C26 10 34 4 42 5 C40 8 42 11 39 13 C42 15 40 19 37 19 C38 23 33 25 24 22 Z"
        fill="#3f7a5a"
        stroke="#1f3a2e"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M24 22 C17 15 10 14 6 13" fill="none" stroke="#1f3a2e" strokeWidth="0.8" opacity="0.6" />
      <path d="M24 22 C29 14 35 9 40 7" fill="none" stroke="#1f3a2e" strokeWidth="0.8" opacity="0.6" />
      <circle cx="21" cy="25" r="4.2" fill="#e0434a" stroke="#7f1013" strokeWidth="1" />
      <circle cx="28" cy="26" r="4.2" fill="#e0434a" stroke="#7f1013" strokeWidth="1" />
      <circle cx="24.5" cy="31" r="4.2" fill="#c8282d" stroke="#7f1013" strokeWidth="1" />
      <circle cx="19.8" cy="23.6" r="1.2" fill="#fff" opacity="0.8" />
      <circle cx="26.8" cy="24.6" r="1.2" fill="#fff" opacity="0.8" />
      <circle cx="23.3" cy="29.6" r="1.2" fill="#fff" opacity="0.8" />
    </svg>
  );
}

/** A gold bow with tails, for the corner of the gift tag. */
export function Bow({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 56" aria-hidden className={className}>
      <path d="M30 26 L20 52 L26 48 L30 54 L33 28 Z" fill="#b8892f" />
      <path d="M34 26 L44 52 L38 48 L34 54 L31 28 Z" fill="#a37a28" />
      <path d="M32 24 C22 8 6 8 6 18 C6 28 22 30 32 24 Z" fill="#d4a94f" stroke="#85601a" strokeWidth="1.5" />
      <path d="M32 24 C42 8 58 8 58 18 C58 28 42 30 32 24 Z" fill="#e6c36e" stroke="#85601a" strokeWidth="1.5" />
      <path d="M14 16 C18 14 24 17 28 22" fill="none" stroke="#fff4d6" strokeWidth="1.5" opacity="0.7" strokeLinecap="round" />
      <path d="M50 16 C46 14 40 17 36 22" fill="none" stroke="#85601a" strokeWidth="1.2" opacity="0.5" strokeLinecap="round" />
      <rect x="26" y="18" width="12" height="12" rx="4" fill="#d4a94f" stroke="#85601a" strokeWidth="1.5" />
      <rect x="28.5" y="20" width="4" height="3" rx="1.5" fill="#fff4d6" opacity="0.7" />
    </svg>
  );
}

/** A gold flourish with a star in the middle, used under the name. */
export function Flourish({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 220 24" aria-hidden className={className}>
      <path
        d="M96 12 C80 12 74 4 62 6 C52 8 54 18 62 16 C68 15 66 9 60 10 M96 12 C70 13 40 20 4 12"
        fill="none"
        stroke="#d4a94f"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path
        d="M124 12 C140 12 146 4 158 6 C168 8 166 18 158 16 C152 15 154 9 160 10 M124 12 C150 13 180 20 216 12"
        fill="none"
        stroke="#d4a94f"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <path d="M110 3 L112.6 9.4 L119 12 L112.6 14.6 L110 21 L107.4 14.6 L101 12 L107.4 9.4 Z" fill="#ffd166" />
    </svg>
  );
}
