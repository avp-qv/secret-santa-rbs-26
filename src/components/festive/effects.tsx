// Decorative, server-rendered Christmas effects (pure CSS animation).

/** Small tree mark for the header, matching the dashboard tree. */
export function TreeLogo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 36" aria-hidden className={className}>
      <path d="M16 6 L6 20 Q16 23 26 20 Z" fill="#3f7a5a" />
      <path d="M16 12 L4 28 Q16 31.5 28 28 Z" fill="#2f6a4c" />
      <rect x="14" y="28.5" width="4" height="5" rx="1" fill="#7d5131" />
      <circle cx="12" cy="20.5" r="1.6" fill="#ff5a5f" className="bulb fx" style={{ "--d": "0s" } as React.CSSProperties} />
      <circle cx="19.5" cy="18.5" r="1.6" fill="#ffd166" className="bulb fx" style={{ "--d": "0.6s" } as React.CSSProperties} />
      <circle cx="16" cy="26" r="1.6" fill="#7ee2b8" className="bulb fx" style={{ "--d": "1.2s" } as React.CSSProperties} />
      <circle cx="9" cy="27" r="1.4" fill="#fff4d6" className="bulb fx" style={{ "--d": "0.3s" } as React.CSSProperties} />
      <circle cx="23" cy="26.5" r="1.4" fill="#ff5a5f" className="bulb fx" style={{ "--d": "0.9s" } as React.CSSProperties} />
      <path d="M16 1 L17.4 4.2 L20.8 4.4 L18.2 6.6 L19 10 L16 8.2 L13 10 L13.8 6.6 L11.2 4.4 L14.6 4.2 Z" fill="#ffd166" />
    </svg>
  );
}

const BULB_COLORS = ["#e0434a", "#f2c14e", "#4fb286", "#f7f3e8", "#e0434a", "#f2c14e", "#6aa6e8"];

/** A strand of hanging fairy lights, e.g. along the bottom edge of the header. */
export function StringLights({ count = 26, className = "" }: { count?: number; className?: string }) {
  return (
    <div aria-hidden className={`pointer-events-none relative h-5 select-none ${className}`}>
      {/* The wire: a gentle scallop drawn with a repeating radial gradient. */}
      <div
        className="absolute inset-x-0 top-0 h-3"
        style={{
          backgroundImage: "radial-gradient(ellipse 22px 10px at 50% 0, transparent 9px, rgb(20 30 24 / 0.75) 9.5px, transparent 11px)",
          backgroundSize: "44px 12px",
        }}
      />
      <div className="absolute inset-x-0 top-1 flex justify-around px-2">
        {Array.from({ length: count }, (_, i) => {
          const color = BULB_COLORS[i % BULB_COLORS.length];
          return (
            <span
              key={i}
              className={`bulb fx block h-3 w-2 rounded-b-full ${i >= 14 ? "max-sm:hidden" : ""}`}
              style={
                {
                  background: color,
                  boxShadow: `0 0 8px 2px ${color}99`,
                  transform: `translateY(${(i % 2) * 3}px) rotate(${i % 2 ? 8 : -8}deg)`,
                  "--d": `${(i * 0.37) % 2.4}s`,
                  "--t": `${1.4 + ((i * 7) % 10) / 10}s`,
                } as React.CSSProperties
              }
            />
          );
        })}
      </div>
    </div>
  );
}

/**
 * Deterministic pseudo-random numbers in [0, 1), so server and client render
 * the same flakes. Integer hashing only: no floating-point trig, which can
 * differ between engines and break hydration.
 */
function seeded(i: number, salt: number): number {
  let h = Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt + 1, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
}

/** Gently falling snow, layered behind content (hidden for reduced motion or when effects are off). */
export function Snowfall({ count = 36, className = "" }: { count?: number; className?: string }) {
  return (
    <div aria-hidden className={`snow-layer pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      {Array.from({ length: count }, (_, i) => {
        const size = 2 + seeded(i, 1) * 4;
        return (
          <span
            key={i}
            className="snowflake fx"
            style={
              {
                left: `${seeded(i, 2) * 100}%`,
                width: size,
                height: size,
                opacity: 0.35 + seeded(i, 3) * 0.55,
                filter: size > 4.5 ? "blur(1px)" : undefined,
                "--t": `${9 + seeded(i, 4) * 10}s`,
                "--d": `${-seeded(i, 5) * 18}s`,
                "--sway": `${(seeded(i, 6) - 0.5) * 80}px`,
              } as React.CSSProperties
            }
          />
        );
      })}
    </div>
  );
}
