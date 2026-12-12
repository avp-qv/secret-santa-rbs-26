import Link from "next/link";
import { EyeOff, MessagesSquare, ShieldAlert, Sparkles } from "lucide-react";
import { Page } from "@/components/page";
import { Badge, Button, EmptyState, PageHeader, Surface } from "@/components/ui";
import { formatDateTimeIST } from "@/lib/format";
import { requireMember } from "@/lib/server/auth/current-user";
import { getNotices, getThread, messageQuota, threadsToken, type MessageQuota, type Thread, type ThreadSide } from "@/lib/server/messages";
import { getGroupChat, groupChatToken } from "@/lib/server/group-chat";
import { dismissNoticeAction } from "./actions";
import { GroupChat } from "./group-chat";
import { ComposeForm, ReportButton } from "./message-forms";
import { MessagePoller, MessageTabs, NewBadge } from "./message-tabs";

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

const COPY = {
  santa: {
    intro: "Your Santa knows they're buying for you, but you'll never learn who they are. Nothing here shows whether or when they read your messages.",
    notDrawn: "You can message your Santa once names are drawn.",
    empty: "No messages yet. Say hello, or drop a hint about what you'd love!",
    them: "Your Santa",
  },
  child: {
    intro: "Your Child doesn't know who you are, and nothing here shows whether or when they read your messages.",
    notDrawn: "You can message your Child once names are drawn.",
    empty: "Nothing yet. Say hello, or wait for a hint from your Child!",
    them: "Your Child",
  },
} as const;

function Conversation({ side, thread, quota }: { side: ThreadSide; thread: Thread; quota: MessageQuota }) {
  const copy = COPY[side];
  return (
    <Surface>
      <p className="mb-4 text-sm text-muted">{copy.intro}</p>
      {thread.kind === "not_drawn" && <EmptyState icon={MessagesSquare} title="Not yet">{copy.notDrawn}</EmptyState>}
      {thread.kind === "not_in_draw" && <EmptyState icon={MessagesSquare} title="Not in this draw">You&apos;re not in this draw.</EmptyState>}
      {thread.kind === "spin_first" && (
        <EmptyState icon={Sparkles} title={thread.waiting > 0 ? `${thread.waiting} message${thread.waiting === 1 ? "" : "s"} waiting` : "Spin first"}>
          <Link href="/mission" className="font-bold text-santa underline">
            Spin the wheel
          </Link>{" "}
          to find out who you&apos;re Santa for, then come back to chat.
        </EmptyState>
      )}
      {thread.kind === "ok" && (
        <div className="space-y-5">
          {thread.messages.length === 0 ? (
            <p className="rounded-2xl bg-cream px-4 py-6 text-center text-muted">{copy.empty}</p>
          ) : (
            <ol className="space-y-3">
              {thread.messages.map((m, i) => (
                <Bubble
                  key={m.id}
                  i={i}
                  mine={m.mine}
                  body={m.body}
                  meta={
                    m.mine ? (
                      <>
                        <span>{formatDateTimeIST(m.createdAt)}</span>
                        {m.fromPreviousChild && <Badge tone="gold">To your previous Child</Badge>}
                        {m.hidden && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-santa px-2 py-0.5 font-bold text-white">
                            <EyeOff className="size-3" aria-hidden /> Hidden by an admin
                          </span>
                        )}
                      </>
                    ) : (
                      <>
                        <span>
                          {copy.them} · {formatDateTimeIST(m.createdAt)}
                        </span>
                        <NewBadge id={m.id} />
                        {m.fromPreviousChild && <Badge tone="gold">From your previous Child</Badge>}
                        {m.reported ? <span className="font-bold">Reported</span> : <ReportButton messageId={m.id} />}
                      </>
                    )
                  }
                />
              ))}
            </ol>
          )}
          {thread.canSend ? (
            <ComposeForm to={side} quota={quota} />
          ) : (
            <p className="text-muted">{side === "child" && !thread.messages.length ? "Messaging opens once you've spun the wheel." : "Messaging has closed."}</p>
          )}
        </div>
      )}
    </Surface>
  );
}

export default async function MessagesPage() {
  const user = await requireMember();
  const [santaThread, childThread, notices, token, quota, group, groupToken] = await Promise.all([
    getThread(user, "santa"),
    getThread(user, "child"),
    getNotices(user),
    threadsToken(user),
    messageQuota(user),
    getGroupChat(user),
    groupChatToken(user),
  ]);
  const newIn = (t: Thread) => (t.kind === "ok" ? t.messages.filter((m) => m.isNew).map((m) => m.id) : []);

  return (
    <Page className="mx-auto max-w-3xl">
      <PageHeader icon={MessagesSquare} title="Messages" subtitle="Anonymous chats with your Secret Santa and your Child, plus a group chat with the whole team." />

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

      <MessagePoller token={`${token}|${groupToken}`} />
      <MessageTabs
        santaPanel={<Conversation side="santa" thread={santaThread} quota={quota} />}
        childPanel={<Conversation side="child" thread={childThread} quota={quota} />}
        groupPanel={
          <Surface>
            <GroupChat messages={group.messages} members={group.members} isAdmin={user.role === "admin"} />
          </Surface>
        }
        newSanta={newIn(santaThread)}
        newChild={newIn(childThread)}
      />
    </Page>
  );
}
