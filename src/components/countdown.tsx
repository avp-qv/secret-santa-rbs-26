"use client";

import { useEffect, useState } from "react";
import { timeUntil } from "@/lib/format";

/**
 * The first render uses the server's clock (so server and client HTML match);
 * afterwards it ticks with the client clock corrected by the server offset, so
 * a laptop with the wrong time still counts correctly.
 */
function useNow(serverNow: string, everyMs: number): number {
  const [now, setNow] = useState(() => Date.parse(serverNow));
  useEffect(() => {
    const offset = Date.parse(serverNow) - Date.now();
    const tick = () => setNow(Date.now() + offset);
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, everyMs);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [serverNow, everyMs]);
  return now;
}

/** "in 3 days, 4 hours" style text. */
export function Countdown({ target, serverNow }: { target: string; serverNow: string }) {
  const now = useNow(serverNow, 30_000);
  return <span>{timeUntil(Date.parse(target), now) ?? "Now!"}</span>;
}

/** Big day / hour / minute / second tiles for the dashboard hero. */
export function CountdownTiles({ target, serverNow, className = "" }: { target: string; serverNow: string; className?: string }) {
  const now = useNow(serverNow, 1000);
  const ms = Math.max(0, Date.parse(target) - now);
  const parts = [
    { label: "days", value: Math.floor(ms / 86_400_000) },
    { label: "hours", value: Math.floor(ms / 3_600_000) % 24 },
    { label: "mins", value: Math.floor(ms / 60_000) % 60 },
    { label: "secs", value: Math.floor(ms / 1000) % 60 },
  ];
  return (
    <div className={`flex gap-2 ${className}`} role="timer" aria-label={timeUntil(Date.parse(target), now) ?? "now"}>
      {parts.map((p) => (
        <div key={p.label} className="w-16 rounded-2xl border border-white/15 bg-white/10 px-2 py-2 text-center backdrop-blur-sm" aria-hidden>
          {/* Keyed on the value so each change re-runs the small pop animation. */}
          <span key={p.value} className="pop block text-2xl leading-none font-bold text-cream tabular-nums">
            {String(p.value).padStart(2, "0")}
          </span>
          <span className="mt-1 block text-[10px] font-bold tracking-widest text-gold uppercase">{p.label}</span>
        </div>
      ))}
    </div>
  );
}
