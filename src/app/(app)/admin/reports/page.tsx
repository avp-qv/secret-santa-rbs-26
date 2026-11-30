import { formatDateTimeIST } from "@/lib/format";
import { listReports } from "@/lib/server/admin/moderation";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { ReportActions } from "./report-actions";

export const metadata = { title: "Reports · RBS Secret Santa" };

const STATUS_LABEL = { open: "Open", dismissed: "Dismissed", message_hidden: "Message hidden" } as const;

export default async function ReportsPage() {
  const admin = await requireAdmin();
  const reports = await listReports(admin);
  const open = reports.filter((r) => r.status === "open").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-script text-5xl leading-none text-pine">Reported messages</h1>
        <p className="text-muted">
          {open} open. You see only the message and when it was sent: never who sent it or who received it.
        </p>
      </div>

      {reports.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-gold/60 p-6 text-center text-muted">Nothing reported. 🎉</p>
      ) : (
        <ul className="space-y-4">
          {reports.map((r) => (
            <li key={r.id} className="space-y-3 rounded-2xl border border-gold/40 bg-paper p-5">
              <p className="rounded-lg bg-white p-3 break-words whitespace-pre-wrap">{r.body}</p>
              <p className="text-sm text-muted">
                Sent {formatDateTimeIST(r.sentAt)} · reported {formatDateTimeIST(r.reportedAt)} · {STATUS_LABEL[r.status]}
                {r.messageHidden && r.status !== "message_hidden" && " · hidden"}
              </p>
              {r.reason && <p className="text-sm">Reason given: “{r.reason}”</p>}
              {r.status === "open" && <ReportActions reportId={r.id} />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
