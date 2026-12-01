import { Flag, PartyPopper } from "lucide-react";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { formatDateTimeIST } from "@/lib/format";
import { listReports } from "@/lib/server/admin/moderation";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { ReportActions } from "./report-actions";

export const metadata = { title: "Reports · RBS Secret Santa" };

const STATUS_LABEL = { open: "Open", dismissed: "Dismissed", message_hidden: "Message hidden" } as const;
const STATUS_TONE = { open: "solid", dismissed: "muted", message_hidden: "gold" } as const;

export default async function ReportsPage() {
  const admin = await requireAdmin();
  const reports = await listReports(admin);
  const open = reports.filter((r) => r.status === "open").length;

  return (
    <>
      <PageHeader
        icon={Flag}
        title="Reported messages"
        subtitle={`${open} open. You see only the message and when it was sent: never who sent it or who received it.`}
      />

      {reports.length === 0 ? (
        <EmptyState icon={PartyPopper} title="Nothing reported">
          Everyone is being kind. Reports from the messages page show up here.
        </EmptyState>
      ) : (
        <ul className="space-y-4">
          {reports.map((r, i) => (
            <li
              key={r.id}
              className={`rise space-y-3 rounded-3xl border bg-paper p-5 shadow-[var(--shadow-soft)] ${r.status === "open" ? "border-santa/35" : "border-gold/35"}`}
              style={{ "--i": Math.min(i, 8) } as React.CSSProperties}
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
                {r.messageHidden && r.status !== "message_hidden" && <Badge tone="gold">hidden</Badge>}
                <span className="text-sm text-muted">
                  Sent {formatDateTimeIST(r.sentAt)} · reported {formatDateTimeIST(r.reportedAt)}
                </span>
              </div>
              <p className="rounded-2xl border border-gold/25 bg-white p-4 break-words whitespace-pre-wrap">{r.body}</p>
              {r.reason && <p className="text-sm">Reason given: “{r.reason}”</p>}
              {r.status === "open" && <ReportActions reportId={r.id} />}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
