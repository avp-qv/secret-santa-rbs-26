"use client";

import { Flag, Send } from "lucide-react";
import { useActionState, type FormEvent } from "react";
import { Button, FormMessage, inputClass } from "@/components/ui";
import type { MessageQuota } from "@/lib/server/messages";
import { reportMessageAction, sendMessageAction } from "./actions";

const MAX = 1000;

function waitText(seconds: number) {
  return seconds <= 90 * 60 ? `${Math.max(1, Math.ceil(seconds / 60))} min` : `${Math.ceil(seconds / 3600)} hours`;
}

export function ComposeForm({ to, quota }: { to: "santa" | "child"; quota: MessageQuota }) {
  const [state, action, pending] = useActionState(sendMessageAction, {});
  const blocked = quota.left === 0;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="to" value={to} />
      <label className="block">
        <span className="sr-only">Message to your {to === "santa" ? "Santa" : "Child"}</span>
        <textarea
          // Remount with the echoed text after a failed send (React resets forms).
          key={state.values?.body ?? ""}
          name="body"
          defaultValue={state.values?.body}
          maxLength={MAX}
          rows={3}
          required
          disabled={blocked}
          placeholder="Drop a hint, ask a question, or just say hi!"
          className={`${inputClass} resize-y`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || blocked}>
          <Send className="size-4" aria-hidden />
          {pending ? "Sending…" : "Send anonymously"}
        </Button>
        <span className="text-xs text-muted">Plain text, up to {MAX} characters.</span>
        <FormMessage error={state.error} success={state.success} />
      </div>
      <p aria-live="polite" className={`text-xs font-bold ${blocked ? "text-santa" : quota.left <= 3 ? "text-gold-ink" : "text-muted"}`}>
        {blocked
          ? `You've used all ${quota.limit} messages for this ${quota.window}. You can send again in about ${waitText(quota.resetsInSeconds)}.`
          : `${quota.left} of ${quota.limit} messages left this ${quota.window}${quota.left < quota.limit ? ` (resets in about ${waitText(quota.resetsInSeconds)})` : ""}, shared across both chats.`}
      </p>
    </form>
  );
}

export function ReportButton({ messageId }: { messageId: string }) {
  const [state, action, pending] = useActionState(reportMessageAction, {});
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    const reason = window.prompt("Report this message to the admins? You can add a short reason (optional).");
    if (reason === null) {
      e.preventDefault();
      return;
    }
    (e.currentTarget.elements.namedItem("reason") as HTMLInputElement).value = reason;
  };
  if (state.success) return <span className="pop text-xs font-bold text-pine">{state.success}</span>;
  return (
    <form action={action} onSubmit={onSubmit} className="inline">
      <input type="hidden" name="messageId" value={messageId} />
      <input type="hidden" name="reason" />
      <button type="submit" disabled={pending} className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-muted transition hover:text-santa">
        <Flag className="size-3" aria-hidden /> Report
      </button>
      {state.error && <span className="ml-2 text-xs text-santa">{state.error}</span>}
    </form>
  );
}
