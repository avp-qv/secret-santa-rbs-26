"use client";

import { Flag, Send } from "lucide-react";
import { useActionState, type FormEvent } from "react";
import { Button, FormMessage, inputClass } from "@/components/ui";
import { reportMessageAction, sendMessageAction } from "./actions";

const MAX = 1000;

export function ComposeForm() {
  const [state, action, pending] = useActionState(sendMessageAction, {});
  return (
    <form action={action} className="space-y-2">
      <label className="block">
        <span className="sr-only">Message to your Santa</span>
        <textarea
          // Remount with the echoed text after a failed send (React resets forms).
          key={state.values?.body ?? ""}
          name="body"
          defaultValue={state.values?.body}
          maxLength={MAX}
          rows={3}
          required
          placeholder="Drop a hint, ask a question, or just say hi!"
          className={`${inputClass} resize-y`}
        />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          <Send className="size-4" aria-hidden />
          {pending ? "Sending…" : "Send anonymously"}
        </Button>
        <span className="text-xs text-muted">Plain text, up to {MAX} characters.</span>
        <FormMessage error={state.error} success={state.success} />
      </div>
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
