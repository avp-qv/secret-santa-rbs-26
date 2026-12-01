import { Siren } from "lucide-react";
import { formatDateTimeIST } from "@/lib/format";
import { CONFIRMATION_PHRASE, listRequests, VIEW_MINUTES } from "@/lib/server/admin/break-glass";
import { listPeople } from "@/lib/server/admin/people";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { getDrawStatus } from "@/lib/server/draw/admin";
import { DecideButtons, EmergencyResetForm, RequestForm, RevealPanel } from "./emergency-forms";

export const metadata = { title: "Emergency access · RBS Secret Santa" };

const STATUS_LABEL = {
  pending: "Waiting for approval",
  approved: "Approved",
  rejected: "Rejected",
  consumed: "Used",
  expired: "Expired",
} as const;

export default async function EmergencyPage() {
  const admin = await requireAdmin();
  const [requests, people, status] = await Promise.all([listRequests(admin), listPeople(admin), getDrawStatus(admin)]);
  const targets = people.filter((p) => p.inDraw && p.id !== admin.id).map((p) => ({ id: p.id, name: p.displayName }));

  return (
    <div className="space-y-6">
      <div className="rise flex items-start gap-3">
        <span className="mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-santa text-white shadow-[var(--shadow-soft)]">
          <Siren className="size-5" aria-hidden />
        </span>
        <div className="space-y-2">
          <h1 className="font-script text-4xl leading-none text-santa sm:text-5xl">Emergency access</h1>
          <p className="max-w-2xl">
            Only for real problems, for example a gift that can&apos;t be delivered. You can see <strong>one</strong> fact
            (one person&apos;s Santa or Child) for {VIEW_MINUTES} minutes. The other admin must approve, is notified every
            time it is used, and every step is permanently recorded in the audit log with your reason.
          </p>
        </div>
      </div>

      <section className="rise space-y-3 rounded-3xl border border-santa/30 bg-paper p-5 shadow-[var(--shadow-soft)] sm:p-6" style={{ "--i": 1 } as React.CSSProperties}>
        <h2 className="text-lg font-bold">New request</h2>
        {targets.length === 0 && status.state !== "locked" ? (
          <p className="text-muted">There is no draw to look into yet.</p>
        ) : (
          <RequestForm people={targets} phrase={CONFIRMATION_PHRASE} canReset={status.state === "locked"} />
        )}
      </section>

      <section className="rise space-y-3" style={{ "--i": 2 } as React.CSSProperties}>
        <h2 className="text-lg font-bold">Requests</h2>
        {requests.length === 0 ? (
          <p className="text-muted">None so far.</p>
        ) : (
          <ul className="space-y-3">
            {requests.map((r) => (
              <li key={r.id} className="space-y-2 rounded-3xl border border-gold/35 bg-paper p-5 shadow-[var(--shadow-soft)]">
                <p>
                  <strong>@{r.requester}</strong> asked{" "}
                  {r.scope === "reset" ? (
                    "to reset the locked draw"
                  ) : (
                    <>
                      who <strong>{r.target}</strong>
                      {r.scope === "child" ? " is buying for" : "’s Santa is"}
                    </>
                  )}
                </p>
                <p className="text-sm">Reason: “{r.reason}”</p>
                <p className="text-sm text-muted">
                  {formatDateTimeIST(r.createdAt)} · {STATUS_LABEL[r.status]}
                  {r.approver && ` by @${r.approver}`}
                  {r.status === "approved" && r.expiresAt && ` · until ${formatDateTimeIST(r.expiresAt)}`}
                </p>
                {r.canApprove && <DecideButtons requestId={r.id} />}
                {r.canUse && (r.scope === "reset" ? <EmergencyResetForm requestId={r.id} /> : <RevealPanel requestId={r.id} />)}
                {r.mine && r.status === "pending" && <p className="text-sm text-muted">Waiting for the other admin.</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
