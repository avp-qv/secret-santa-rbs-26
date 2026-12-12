"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Send, Trash2 } from "lucide-react";
import { Button, FormMessage } from "@/components/ui";
import { formatDateTimeIST } from "@/lib/format";
import type { GroupMessage } from "@/lib/server/group-chat";
import { MembersProvider, MentionText, MentionTextarea, type Member } from "../hints/mentions-ui";
import { deleteGroupMessageAction, sendGroupMessageAction } from "./actions";

const MAX = 500;

export function GroupChat({ messages, members, isAdmin }: { messages: GroupMessage[]; members: Member[]; isAdmin: boolean }) {
  const [text, setText] = useState("");
  const [state, action, pending] = useActionState(async (prev: Parameters<typeof sendGroupMessageAction>[0], form: FormData) => {
    const result = await sendGroupMessageAction(prev, form);
    if (result.success) setText("");
    return result;
  }, {});
  const list = useRef<HTMLOListElement>(null);
  const last = messages.at(-1)?.id;
  const me = members.find((m) => m.isMe)?.username;

  // Keep the newest message in view, like any chat.
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight });
  }, [last]);

  return (
    <MembersProvider members={members}>
      <div className="space-y-4">
        <p className="text-sm text-muted">The group chat: everyone can read it and everyone sees who wrote what. Type @ to mention someone. Keep it kind and office-friendly.</p>
        {messages.length === 0 ? (
          <p className="rounded-2xl bg-cream px-4 py-10 text-center text-muted">It&apos;s quiet in here. Break the ice and say hello!</p>
        ) : (
          <ol ref={list} className="max-h-[28rem] space-y-3 overflow-y-auto rounded-2xl bg-cream/60 p-3">
            {messages.map((m) => (
              <li key={m.id} className={`flex ${m.mine ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] rounded-3xl px-4 py-2.5 shadow-[var(--shadow-soft)] ${
                    m.mine ? "rounded-br-lg border border-gold/50 bg-gold/20" : "rounded-bl-lg border border-gold/35 bg-white"
                  } ${me && !m.mine && m.body.toLowerCase().includes(`@${me}`) ? "ring-2 ring-gold" : ""}`}
                >
                  {!m.mine && <p className="text-xs font-bold text-santa">{m.author.displayName}</p>}
                  <p className="break-words whitespace-pre-wrap">
                    <MentionText text={m.body} />
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-xs text-muted">
                    <span>{formatDateTimeIST(m.createdAt)}</span>
                    {(m.mine || isAdmin) && (
                      <form action={deleteGroupMessageAction}>
                        <input type="hidden" name="messageId" value={m.id} />
                        <button type="submit" className="inline-flex cursor-pointer items-center gap-1 font-bold transition hover:text-berry" aria-label="Delete message">
                          <Trash2 className="size-3" aria-hidden /> Delete
                        </button>
                      </form>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
        <form action={action} className="space-y-2">
          <MentionTextarea name="body" value={text} onChange={setText} maxLength={MAX} rows={2} label="Message to the group" placeholder="Say something to the group... type @ to mention" />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending || text.trim() === ""}>
              <Send className="size-4" aria-hidden />
              {pending ? "Sending…" : "Send to the group"}
            </Button>
            <span className="text-xs text-muted">Up to {MAX} characters.</span>
            <FormMessage error={state.error} />
          </div>
        </form>
      </div>
    </MembersProvider>
  );
}
