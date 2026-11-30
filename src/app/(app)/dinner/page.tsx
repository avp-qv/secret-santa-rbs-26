import { CalendarClock, PartyPopper, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { ResultsBars } from "@/components/results-bars";
import { Page } from "@/components/page";
import { EmptyState, PageHeader, Surface } from "@/components/ui";
import { formatDateTimeIST } from "@/lib/format";
import { requireMember } from "@/lib/server/auth/current-user";
import { getPoll, type Poll, type PollView } from "@/lib/server/polls";
import { VoteForm } from "./vote-form";

export const metadata = { title: "Team dinner · RBS Secret Santa" };

const COPY: Record<Poll, { id: string; icon: LucideIcon; title: string; waiting: string }> = {
  dinner: { id: "dinner", icon: UtensilsCrossed, title: "Team dinner", waiting: "The dinner options will appear here soon. Get hungry!" },
  activity: { id: "activities", icon: PartyPopper, title: "Team activities", waiting: "The admins are lining up some fun places. Check back soon!" },
};

function PollSection({ poll, view: d, i }: { poll: Poll; view: PollView; i: number }) {
  const copy = COPY[poll];
  const Icon = copy.icon;
  const myChoice = d.options.find((o) => o.id === d.myVote);

  return (
    <section id={copy.id} aria-labelledby={`${copy.id}-title`} className="scroll-mt-24 space-y-4">
      <h2 id={`${copy.id}-title`} className="rise flex items-center gap-2 font-script text-4xl text-pine" style={{ "--i": i } as React.CSSProperties}>
        <Icon className="size-6 text-santa" aria-hidden /> {copy.title}
      </h2>

      {d.status === "not_started" && (
        <EmptyState icon={Icon} title="Voting hasn't started yet">
          {copy.waiting}
        </EmptyState>
      )}

      {d.status === "open" && (
        <Surface className="rise space-y-4" style={{ "--i": i + 1 } as React.CSSProperties}>
          {d.closesAt && (
            <p className="inline-flex items-center gap-2 rounded-full bg-gold/15 px-3 py-1 text-sm font-semibold text-gold-ink">
              <CalendarClock className="size-4" aria-hidden /> Voting closes {formatDateTimeIST(d.closesAt)}
            </p>
          )}
          {d.options.length === 0 ? <p className="text-muted">No options yet.</p> : <VoteForm poll={poll} options={d.options} myVote={d.myVote} />}
        </Surface>
      )}

      {d.status === "closed" && (
        <p className="rise rounded-2xl bg-pine/5 px-4 py-3">
          Voting has closed.{myChoice && <> You voted for <strong>{myChoice.label}</strong>.</>}
        </p>
      )}

      {d.status !== "not_started" && (
        <Surface className="rise" style={{ "--i": i + 2 } as React.CSSProperties}>
          <h3 className="mb-4 font-script text-3xl text-pine">Results</h3>
          {d.results ? (
            <ResultsBars results={d.results} highlight={d.myVote} />
          ) : (
            <p className="text-muted">
              {d.visibility === "hidden"
                ? "The organisers will share the result."
                : d.visibility === "after_vote" && d.status === "open"
                  ? "Vote to see how it's going."
                  : "Results will appear when voting closes."}
            </p>
          )}
        </Surface>
      )}
    </section>
  );
}

export default async function DinnerPage() {
  const user = await requireMember();
  const [dinner, activity] = await Promise.all([getPoll("dinner", user), getPoll("activity", user)]);

  return (
    <Page className="mx-auto max-w-3xl">
      <PageHeader
        icon={UtensilsCrossed}
        title="Team dinner & activities"
        subtitle="One vote each per poll, changeable until voting closes. Nobody sees who voted for what."
      />
      <PollSection poll="dinner" view={dinner} i={1} />
      <PollSection poll="activity" view={activity} i={4} />
    </Page>
  );
}
