import Link from "next/link";
import { PartyPopper, UtensilsCrossed, type LucideIcon } from "lucide-react";
import { ResultsBars } from "@/components/results-bars";
import { Badge, PageHeader } from "@/components/ui";
import { toIstInput } from "@/lib/ist";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { getAdminPoll, type AdminPoll, type Poll } from "@/lib/server/polls";
import { AddOptionForm, OptionRow, VotingForm } from "./dinner-admin";

export const metadata = { title: "Dinner & activities · RBS Secret Santa" };

const STATUS_LABEL = { not_started: "Not started", open: "Open", closed: "Closed" } as const;
const STATUS_TONE = { not_started: "muted", open: "green", closed: "gold" } as const;

const COPY: Record<Poll, { id: string; title: string; icon: LucideIcon; optionsHint: string }> = {
  dinner: { id: "dinner", title: "Team dinner", icon: UtensilsCrossed, optionsHint: "Restaurants people can vote for." },
  activity: { id: "activities", title: "Team activities", icon: PartyPopper, optionsHint: "Places or activities people can vote for." },
};

const card = "space-y-3 rounded-3xl border border-gold/35 bg-paper p-5 shadow-[var(--shadow-soft)]";

function PollAdmin({ poll, d, i }: { poll: Poll; d: AdminPoll; i: number }) {
  const copy = COPY[poll];
  const Icon = copy.icon;
  const totalVotes = d.results.options.reduce((n, o) => n + o.votes, 0);
  return (
    <section id={copy.id} className="rise scroll-mt-24 space-y-4" style={{ "--i": i } as React.CSSProperties}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex size-11 items-center justify-center rounded-2xl bg-santa text-white shadow-[var(--shadow-soft)]">
          <Icon className="size-5" aria-hidden />
        </span>
        <h2 className="font-script text-4xl leading-none text-pine">{copy.title}</h2>
        <Badge tone={STATUS_TONE[d.status]}>Voting: {STATUS_LABEL[d.status]}</Badge>
        {d.status === "closed" && d.storedStatus === "open" && <span className="text-sm text-muted">(the deadline has passed)</span>}
        <span className="ml-auto text-sm font-semibold text-muted">
          {d.results.options.length} option{d.results.options.length === 1 ? "" : "s"} · {totalVotes} vote{totalVotes === 1 ? "" : "s"}
        </span>
      </div>

      <section className={card}>
        <h3 className="text-lg font-bold">Voting settings</h3>
        <VotingForm poll={poll} status={d.storedStatus} closesAt={toIstInput(d.closesAt)} visibility={d.visibility} />
      </section>

      {/* Options and live results side by side on wide screens (results only once there are options). */}
      <div className={`grid gap-4 ${d.results.options.length > 0 ? "xl:grid-cols-[3fr_2fr]" : ""}`}>
        <section className={card}>
          <h3 className="text-lg font-bold">Options</h3>
          <p className="text-sm text-muted">{copy.optionsHint}</p>
          {d.results.options.length > 0 && (
            <ul className="divide-y divide-gold/30 rounded-2xl border border-gold/30 bg-white">
              {d.results.options.map((o) => (
                <OptionRow key={o.id} poll={poll} option={{ id: o.id, label: o.label, description: o.description }} votes={o.votes} />
              ))}
            </ul>
          )}
          <AddOptionForm poll={poll} />
        </section>

        {d.results.options.length > 0 && (
          <section className={`${card} xl:self-start`}>
            <h3 className="text-lg font-bold">Results so far</h3>
            <ResultsBars results={d.results} />
          </section>
        )}
      </div>
    </section>
  );
}

export default async function AdminDinnerPage() {
  const admin = await requireAdmin();
  const [dinner, activity] = await Promise.all([getAdminPoll("dinner", admin), getAdminPoll("activity", admin)]);

  return (
    <>
      <PageHeader icon={UtensilsCrossed} title="Dinner & activities" subtitle="Two separate polls, one vote each. Admins see counts only, never who voted for what.">
        <nav aria-label="Polls" className="flex gap-2">
          {(["dinner", "activity"] as const).map((p) => (
            <Link
              key={p}
              href={`#${COPY[p].id}`}
              className="inline-flex min-h-11 items-center rounded-xl border border-gold/40 bg-paper px-4 text-sm font-bold transition duration-200 hover:bg-cream active:scale-[0.97]"
            >
              {COPY[p].title}
            </Link>
          ))}
        </nav>
      </PageHeader>
      <PollAdmin poll="dinner" d={dinner} i={1} />
      <div aria-hidden className="h-px bg-gradient-to-r from-transparent via-gold/50 to-transparent" />
      <PollAdmin poll="activity" d={activity} i={2} />
    </>
  );
}
