import { formatDateTimeIST } from "@/lib/format";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { getDrawStatus } from "@/lib/server/draw/admin";
import type { EventState } from "@/lib/server/event";
import { DrawControls } from "./draw-controls";

export const metadata = { title: "Draw · RBS Secret Santa" };

const STATE_LABEL: Record<EventState, string> = {
  registration_open: "Registration open",
  registration_closed: "Registration closed",
  generated: "Names drawn",
  locked: "Locked (gift exchange)",
  revealed: "Revealed",
};

export default async function DrawPage() {
  const admin = await requireAdmin();
  const status = await getDrawStatus(admin);
  const gen = status.generation;

  const stats = [
    { label: "Stage", value: STATE_LABEL[status.state] },
    { label: "In the draw", value: String(gen?.participantCount ?? status.activeCount) },
    { label: "Have spun", value: gen ? `${gen.spunCount} / ${gen.participantCount}` : "—" },
    { label: "Waiting for approval", value: String(status.pendingCount) },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-script text-5xl leading-none text-pine">The draw</h1>
        <p className="text-muted">Admins see counts only. Nobody, admins included, can see who has whom here.</p>
      </div>

      <dl className="grid gap-3 sm:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-gold/40 bg-paper px-4 py-3">
            <dt className="text-sm text-muted">{s.label}</dt>
            <dd className="text-xl font-semibold">{s.value}</dd>
          </div>
        ))}
      </dl>

      {gen && (
        <p className="text-sm text-muted">
          Drawn {formatDateTimeIST(gen.createdAt)}
          {gen.lockedAt && ` · locked ${formatDateTimeIST(gen.lockedAt)}`}
        </p>
      )}
      {status.pendingCount > 0 && status.state === "registration_closed" && (
        <p className="rounded-lg bg-gold/15 p-3 text-sm">
          {status.pendingCount} account(s) are still waiting for approval and won&apos;t be in the draw unless you approve
          them first (People page).
        </p>
      )}

      <DrawControls state={status.state} activeCount={status.activeCount} spunCount={gen?.spunCount ?? 0} />
    </div>
  );
}
