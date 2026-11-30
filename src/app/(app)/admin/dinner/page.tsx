import { ResultsBars } from "@/components/results-bars";
import { toIstInput } from "@/lib/ist";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { getAdminPoll, type AdminPoll, type Poll } from "@/lib/server/polls";
import { AddOptionForm, OptionRow, VotingForm } from "./dinner-admin";

export const metadata = { title: "Dinner & activities · RBS Secret Santa" };

const STATUS_LABEL = { not_started: "Not started", open: "Open", closed: "Closed" } as const;

const COPY: Record<Poll, { id: string; title: string; optionsHint: string }> = {
  dinner: { id: "dinner", title: "Team dinner", optionsHint: "Restaurants people can vote for." },
  activity: { id: "activities", title: "Team activities", optionsHint: "Places or activities people can vote for." },
};

function PollAdmin({ poll, d }: { poll: Poll; d: AdminPoll }) {
  const copy = COPY[poll];
  return (
    <section id={copy.id} className="scroll-mt-24 space-y-4">
      <div>
        <h2 className="font-script text-4xl leading-none text-pine">{copy.title}</h2>
        <p className="text-muted">
          Voting: <strong>{STATUS_LABEL[d.status]}</strong>
          {d.status === "closed" && d.storedStatus === "open" && " (the deadline has passed)"}.
        </p>
      </div>

      <section className="space-y-3 rounded-2xl border border-gold/40 bg-paper p-5">
        <h3 className="text-lg font-semibold">Voting settings</h3>
        <VotingForm poll={poll} status={d.storedStatus} closesAt={toIstInput(d.closesAt)} visibility={d.visibility} />
      </section>

      <section className="space-y-3 rounded-2xl border border-gold/40 bg-paper p-5">
        <h3 className="text-lg font-semibold">Options</h3>
        <p className="text-sm text-muted">{copy.optionsHint}</p>
        {d.results.options.length > 0 && (
          <ul className="divide-y divide-gold/30 rounded-xl border border-gold/30 bg-white">
            {d.results.options.map((o) => (
              <OptionRow key={o.id} poll={poll} option={{ id: o.id, label: o.label, description: o.description }} votes={o.votes} />
            ))}
          </ul>
        )}
        <AddOptionForm poll={poll} />
      </section>

      {d.results.options.length > 0 && (
        <section className="space-y-3 rounded-2xl border border-gold/40 bg-paper p-5">
          <h3 className="text-lg font-semibold">Results so far</h3>
          <ResultsBars results={d.results} />
        </section>
      )}
    </section>
  );
}

export default async function AdminDinnerPage() {
  const admin = await requireAdmin();
  const [dinner, activity] = await Promise.all([getAdminPoll("dinner", admin), getAdminPoll("activity", admin)]);

  return (
    <div className="space-y-10">
      <div>
        <h1 className="font-script text-5xl leading-none text-pine">Dinner &amp; activities</h1>
        <p className="text-muted">Two separate polls, one vote each. Admins see counts only, never who voted for what.</p>
      </div>
      <PollAdmin poll="dinner" d={dinner} />
      <PollAdmin poll="activity" d={activity} />
    </div>
  );
}
