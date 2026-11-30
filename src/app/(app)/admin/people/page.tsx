import { listPeople } from "@/lib/server/admin/people";
import { getDrawStatus } from "@/lib/server/draw/admin";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { CreateAccountForm } from "./create-account-form";
import { PersonRow, type Stage } from "./person-row";

export const metadata = { title: "People · RBS Secret Santa" };

export default async function PeoplePage() {
  const admin = await requireAdmin();
  const [people, status] = await Promise.all([listPeople(admin), getDrawStatus(admin)]);
  const stage: Stage =
    status.state === "generated" || status.state === "locked" ? "during" : status.state === "revealed" ? "after" : "before";
  const counts = {
    pending: people.filter((p) => p.status === "pending").length,
    active: people.filter((p) => p.status === "active").length,
  };

  return (
    <section className="space-y-4">
      <div>
        <h1 className="font-script text-5xl leading-none text-pine">People</h1>
        <p className="text-sm text-muted">
          {counts.active} active · {counts.pending} waiting for approval
          {stage === "during" && " · names are drawn, so use Add to draw / Drop out to change who takes part"}
        </p>
      </div>
      <CreateAccountForm />
      {people.length === 0 ? (
        <p className="text-muted">No accounts yet.</p>
      ) : (
        <ul className="divide-y divide-gold/30 rounded-2xl border border-gold/40 bg-paper">
          {people.map((p) => (
            <PersonRow
              key={p.id}
              person={{
                id: p.id,
                username: p.username,
                displayName: p.displayName,
                role: p.role,
                status: p.status,
                isRemote: p.isRemote,
                inDraw: p.inDraw,
              }}
              isSelf={p.id === admin.id}
              stage={stage}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
