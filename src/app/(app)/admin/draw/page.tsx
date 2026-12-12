import { Shuffle } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { formatDateTimeIST } from "@/lib/format";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { getDrawStatus } from "@/lib/server/draw/admin";
import { NEXT_STEP, STATE_LABEL, StageStepper, Stat } from "../admin-ui";
import { DrawControls } from "./draw-controls";

export const metadata = { title: "Draw · RBS Secret Santa" };

export default async function DrawPage() {
  const admin = await requireAdmin();
  const status = await getDrawStatus(admin);
  const gen = status.generation;

  return (
    <>
      <PageHeader icon={Shuffle} title="The draw" subtitle="Admins see counts only. Nobody, admins included, can see who has whom here." />

      <section className="rise space-y-6 rounded-3xl border border-gold/35 bg-paper p-5 shadow-[var(--shadow-soft)] sm:p-6" style={{ "--i": 1 } as React.CSSProperties}>
        <StageStepper state={status.state} />
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Stage" value={<span className="text-lg">{STATE_LABEL[status.state]}</span>} />
          <Stat label="In the draw" value={gen?.participantCount ?? status.activeCount} />
          <Stat label="Have spun" value={gen ? `${gen.spunCount} / ${gen.participantCount}` : "—"} />
          <Stat label="Waiting for approval" value={status.pendingCount} tone={status.pendingCount > 0 ? "santa" : "ink"} />
        </dl>
        {gen && (
          <p className="text-sm text-muted">
            Drawn {formatDateTimeIST(gen.createdAt)}
            {gen.lockedAt && ` · locked ${formatDateTimeIST(gen.lockedAt)}`}
          </p>
        )}
      </section>

      <section className="rise space-y-4 rounded-3xl border border-gold/35 bg-paper p-5 shadow-[var(--shadow-soft)] sm:p-6" style={{ "--i": 2 } as React.CSSProperties}>
        <div>
          <h2 className="text-lg font-bold">Next step</h2>
          <p className="text-muted">{NEXT_STEP[status.state].text}</p>
        </div>
        {status.pendingCount > 0 && status.state === "registration_closed" && (
          <p className="rounded-2xl border border-gold/40 bg-gold/15 p-3 text-sm">
            {status.pendingCount} account(s) are still waiting for approval and won&apos;t be in the draw unless you approve
            them first (People page).
          </p>
        )}
        <DrawControls state={status.state} activeCount={gen?.participantCount ?? status.activeCount} spunCount={gen?.spunCount ?? 0} />
      </section>
    </>
  );
}
