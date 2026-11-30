import type { Results } from "@/lib/server/polls";

/** Vote counts as simple bars that grow in. Counts only: no names. */
export function ResultsBars({ results, highlight }: { results: Results; highlight?: string | null }) {
  const max = Math.max(1, ...results.options.map((o) => o.votes));
  const top = Math.max(...results.options.map((o) => o.votes));
  return (
    <div className="space-y-3">
      <ul className="space-y-3">
        {results.options.map((o, i) => {
          const leading = o.votes > 0 && o.votes === top;
          return (
            <li key={o.id}>
              <div className="flex justify-between gap-3 text-sm">
                <span className={`font-semibold ${o.id === highlight ? "text-santa" : ""}`}>
                  {o.label}
                  {o.id === highlight && <span className="ml-2 text-xs font-bold">your vote</span>}
                </span>
                <span className="text-muted tabular-nums">
                  {o.votes} vote{o.votes === 1 ? "" : "s"}
                </span>
              </div>
              <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-gold/20" aria-hidden>
                <div
                  className={`grow-x h-full rounded-full ${leading ? "bg-gradient-to-r from-santa to-gold" : "bg-pine/70"}`}
                  style={{ width: `${(o.votes / max) * 100}%`, "--i": i } as React.CSSProperties}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <p className="text-sm text-muted">
        {results.totalVotes} vote{results.totalVotes === 1 ? "" : "s"} in total
      </p>
    </div>
  );
}
