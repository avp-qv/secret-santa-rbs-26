"use client";

import { useActionState, type FormEvent } from "react";
import { Button, FormMessage } from "@/components/ui";
import { resolveReportAction } from "./actions";

const CONFIRM: Record<string, string> = {
  dismiss: "Dismiss this report and leave the message visible?",
  hide: "Hide this message from its recipient?",
  hide_and_warn: "Hide this message and send its sender a private warning? You won't be told who they are.",
};

export function ReportActions({ reportId }: { reportId: string }) {
  const [state, act, pending] = useActionState(resolveReportAction, {});
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    if (!window.confirm(CONFIRM[submitter?.value ?? ""] ?? "Are you sure?")) e.preventDefault();
  };
  return (
    <form action={act} onSubmit={onSubmit} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="reportId" value={reportId} />
      <Button name="action" value="hide_and_warn" disabled={pending}>
        Hide &amp; warn sender
      </Button>
      <Button name="action" value="hide" variant="quiet" disabled={pending}>
        Hide
      </Button>
      <Button name="action" value="dismiss" variant="quiet" disabled={pending}>
        Dismiss
      </Button>
      <FormMessage error={state.error} success={state.success} />
    </form>
  );
}
