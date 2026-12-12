import { MessageSquareHeart, Star, Trash2 } from "lucide-react";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTimeIST } from "@/lib/format";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { listFeedback } from "@/lib/server/feedback";
import { deleteFeedbackAction } from "./actions";

export const metadata = { title: "Feedback · RBS Secret Santa" };

export default async function FeedbackPage() {
  const admin = await requireAdmin();
  const entries = await listFeedback(admin);
  const rated = entries.filter((e) => e.rating !== null);
  const average = rated.length ? rated.reduce((sum, e) => sum + (e.rating ?? 0), 0) / rated.length : null;

  return (
    <>
      <PageHeader
        icon={MessageSquareHeart}
        title="Feedback"
        subtitle={`${entries.length} message${entries.length === 1 ? "" : "s"}${average !== null ? ` · average rating ${average.toFixed(1)} / 5 from ${rated.length}` : ""}`}
      />

      {entries.length === 0 ? (
        <EmptyState icon={MessageSquareHeart} title="No feedback yet">
          Feedback people send from the Rules page shows up here.
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {entries.map((e, i) => (
            <li key={e.id} className="rise space-y-3 rounded-3xl border border-gold/35 bg-paper p-5 shadow-[var(--shadow-soft)]" style={{ "--i": Math.min(i, 8) } as React.CSSProperties}>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={e.author ? "green" : "muted"}>{e.author ? e.author.displayName : "Anonymous"}</Badge>
                {e.rating !== null && (
                  <span className="inline-flex items-center gap-0.5" role="img" aria-label={`${e.rating} out of 5`}>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star key={n} className={`size-4 ${n <= (e.rating ?? 0) ? "fill-gold text-gold" : "text-muted/30"}`} aria-hidden />
                    ))}
                  </span>
                )}
                <span className="text-sm text-muted">{formatDateTimeIST(e.createdAt)}</span>
                <form action={deleteFeedbackAction} className="ml-auto">
                  <input type="hidden" name="feedbackId" value={e.id} />
                  <button type="submit" className="inline-flex min-h-9 cursor-pointer items-center gap-1 text-xs font-bold text-muted transition hover:text-santa">
                    <Trash2 className="size-3.5" aria-hidden /> Delete
                  </button>
                </form>
              </div>
              {e.body && <p className="rounded-2xl border border-gold/25 bg-white p-4 break-words whitespace-pre-wrap">{e.body}</p>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
