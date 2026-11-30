import Link from "next/link";
import { EyeOff, Inbox, MessagesSquare, ShieldAlert, Sparkles } from "lucide-react";
import { Page } from "@/components/page";
import { Badge, Button, EmptyState, PageHeader, Surface } from "@/components/ui";
import { formatDateTimeIST } from "@/lib/format";
import { requireMember } from "@/lib/server/auth/current-user";
import { getInbox, getNotices, getOutbox } from "@/lib/server/messages";
import { dismissNoticeAction } from "./actions";
import { ComposeForm, ReportButton } from "./message-forms";
import { MessageTabs, NewBadge } from "./message-tabs";

export const metadata = { title: "Messages · RBS Secret Santa" };

function Bubble({ body, mine, meta, i }: { body: string; mine: boolean; meta: React.ReactNode; i: number }) {
  return (
    <li className={`rise flex ${mine ? "justify-end" : "justify-start"}`} style={{ "--i": Math.min(i, 8) } as React.CSSProperties}>
      <div
        className={`max-w-[85%] rounded-3xl px-4 py-3 shadow-[var(--shadow-soft)] ${
          mine ? "rounded-br-lg bg-pine text-cream" : "rounded-bl-lg border border-gold/35 bg-white"
        }`}
      >
        {/* Plain text only; React escapes it, and line breaks are kept. */}
        <p className="break-words whitespace-pre-wrap">{body}</p>
        <div className={`mt-1.5 flex flex-wrap items-center gap-2 text-xs ${mine ? "text-cream/70" : "text-muted"}`}>{meta}</div>
      </div>
    </li>
  );
}

export default async function MessagesPage() {
  const user = await requireMember();
  const [outbox, inbox, notices] = await Promise.all([getOutbox(user), getInbox(user), getNotices(user)]);
  const newIds = inbox.kind === "ok" ? inbox.messages.filter((m) => m.isNew).map((m) => m.id) : [];

  const toSanta = (
    <Surface>
      <p className="mb-4 text-sm text-muted">
        Your Santa knows they&apos;re buying for you, but you&apos;ll never learn who they are. Nothing here shows whether or when they read your messages.
      </p>
      {outbox.kind === "not_drawn" && <EmptyState icon={MessagesSquare} title="Not yet">You can message your Santa once names are drawn.</EmptyState>}
      {outbox.kind === "not_in_draw" && <EmptyState icon={MessagesSquare} title="No Santa to message">You&apos;re not in this draw.</EmptyState>}
      {outbox.kind === "ok" && (
        <div className="space-y-5">
          {outbox.messages.length === 0 ? (
            <p className="rounded-2xl bg-cream px-4 py-6 text-center text-muted">No messages yet. Say hello, or drop a hint about what you&apos;d love!</p>
          ) : (
            <ol className="space-y-3">
              {outbox.messages.map((m, i) => (
                <Bubble
                  key={m.id}
                  i={i}
                  mine
                  body={m.body}
                  meta={
                    <>
                      <span>{formatDateTimeIST(m.createdAt)}</span>
                      {m.hidden && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-santa px-2 py-0.5 font-bold text-white">
                          <EyeOff className="size-3" aria-hidden /> Hidden by an admin
                        </span>
                      )}
                    </>
                  }
                />
              ))}
            </ol>
          )}
          {outbox.canSend ? <ComposeForm /> : <p className="text-muted">Messaging has closed.</p>}
        </div>
      )}
    </Surface>
  );

  const fromChild = (
    <Surface>
      {inbox.kind === "not_drawn" && <EmptyState icon={Inbox} title="Nothing yet">Messages from your Child will appear here after the draw.</EmptyState>}
      {inbox.kind === "not_in_draw" && <EmptyState icon={Inbox} title="Not in this draw">You&apos;re not in this draw.</EmptyState>}
      {inbox.kind === "spin_first" && (
        <EmptyState icon={Sparkles} title={inbox.waiting > 0 ? `${inbox.waiting} message${inbox.waiting === 1 ? "" : "s"} waiting` : "Spin first"}>
          <Link href="/mission" className="font-bold text-santa underline">
            Spin the wheel
          </Link>{" "}
          to find out who you&apos;re Santa for, then come back to read.
        </EmptyState>
      )}
      {inbox.kind === "ok" &&
        (inbox.messages.length === 0 ? (
          <p className="rounded-2xl bg-cream px-4 py-6 text-center text-muted">No messages from your Child yet.</p>
        ) : (
          <ol className="space-y-3">
            {inbox.messages.map((m, i) => (
              <Bubble
                key={m.id}
                i={i}
                mine={false}
                body={m.body}
                meta={
                  <>
                    <span>Anonymous · {formatDateTimeIST(m.createdAt)}</span>
                    <NewBadge id={m.id} />
                    {m.fromPreviousChild && <Badge tone="gold">From your previous Child</Badge>}
                    {m.reported ? <span className="font-bold">Reported</span> : <ReportButton messageId={m.id} />}
                  </>
                }
              />
            ))}
          </ol>
        ))}
    </Surface>
  );

  return (
    <Page className="mx-auto max-w-3xl">
      <PageHeader icon={MessagesSquare} title="Messages" subtitle="Anonymous notes between you and your Secret Santa." />

      {notices.map((n) => (
        <div key={n.id} className="rise flex flex-wrap items-center gap-3 rounded-2xl border border-santa/30 bg-santa/5 p-4">
          <ShieldAlert className="size-5 shrink-0 text-santa" aria-hidden />
          <p className="mr-auto">An admin reviewed a message you sent and hid it. Please keep messages friendly and office-appropriate.</p>
          <form action={dismissNoticeAction}>
            <input type="hidden" name="noticeId" value={n.id} />
            <Button type="submit" variant="quiet" size="sm">
              OK
            </Button>
          </form>
        </div>
      ))}

      <MessageTabs toSanta={toSanta} fromChild={fromChild} newIds={newIds} />
    </Page>
  );
}
