import { Hourglass, UserX, Users } from "lucide-react";
import { Badge, PageHeader } from "@/components/ui";
import { listPeople } from "@/lib/server/admin/people";
import { getDrawStatus } from "@/lib/server/draw/admin";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { Stat } from "../admin-ui";
import { CreateAccountForm } from "./create-account-form";
import { PersonRow, type Stage } from "./person-row";

export const metadata = { title: "People · RBS Secret Santa" };

type Person = Awaited<ReturnType<typeof listPeople>>[number];

const GROUPS = [
  { status: "pending", title: "Waiting for approval", icon: Hourglass, empty: null },
  { status: "active", title: "Members", icon: Users, empty: "No active members yet." },
  { status: "disabled", title: "Disabled", icon: UserX, empty: null },
] as const;

export default async function PeoplePage() {
  const admin = await requireAdmin();
  const [people, status] = await Promise.all([listPeople(admin), getDrawStatus(admin)]);
  const stage: Stage =
    status.state === "generated" || status.state === "locked" ? "during" : status.state === "revealed" ? "after" : "before";
  const byStatus = (s: Person["status"]) => people.filter((p) => p.status === s);
  const inDraw = people.filter((p) => p.inDraw).length;

  return (
    <>
      <PageHeader
        icon={Users}
        title="People"
        subtitle={
          stage === "during"
            ? "Names are drawn, so use Add to draw / Drop out to change who takes part."
            : "Approve sign-ups, create accounts and reset forgotten passwords."
        }
      />

      <dl
        className="rise grid grid-cols-2 gap-3 rounded-3xl border border-gold/35 bg-paper p-3 shadow-[var(--shadow-soft)] sm:grid-cols-4"
        style={{ "--i": 1 } as React.CSSProperties}
      >
        <Stat label="Active" value={byStatus("active").length} />
        <Stat label="Waiting" value={byStatus("pending").length} tone={byStatus("pending").length > 0 ? "santa" : "ink"} />
        <Stat label="In the draw" value={stage === "before" ? "—" : inDraw} />
        <Stat label="Disabled" value={byStatus("disabled").length} />
      </dl>

      <div className="rise" style={{ "--i": 2 } as React.CSSProperties}>
        <CreateAccountForm />
      </div>

      {people.length === 0 ? (
        <p className="text-muted">No accounts yet.</p>
      ) : (
        GROUPS.map((g, gi) => {
          const list = byStatus(g.status);
          if (list.length === 0 && !g.empty) return null;
          const Icon = g.icon;
          return (
            <section key={g.status} className="rise space-y-3" style={{ "--i": 3 + gi } as React.CSSProperties}>
              <h2 className="flex items-center gap-2 text-lg font-bold">
                <Icon className={`size-5 ${g.status === "pending" ? "text-santa" : "text-pine"}`} aria-hidden />
                {g.title}
                <Badge tone={g.status === "pending" ? "solid" : "muted"}>{list.length}</Badge>
              </h2>
              {list.length === 0 ? (
                <p className="text-muted">{g.empty}</p>
              ) : (
                <ul className="divide-y divide-gold/25 overflow-hidden rounded-3xl border border-gold/35 bg-paper shadow-[var(--shadow-soft)]">
                  {list.map((p) => (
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
        })
      )}
    </>
  );
}
