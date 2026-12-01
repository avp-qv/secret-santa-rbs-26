"use client";

import { EyeOff, ShieldAlert } from "lucide-react";
import { useActionState } from "react";
import { ConfirmForm, type ConfirmOptions } from "@/components/confirm-form";
import { Button, FormMessage } from "@/components/ui";
import { resolveReportAction } from "./actions";

const CONFIRM: Record<string, ConfirmOptions> = {
  dismiss: { title: "Dismiss this report?", message: "The message stays visible to its recipient.", confirmLabel: "Dismiss", tone: "default" },
  hide: { title: "Hide this message?", message: "Its recipient won't see it any more.", confirmLabel: "Hide message", icon: EyeOff },
  hide_and_warn: {
    title: "Hide and warn?",
    message: "The message is hidden and its sender gets a private warning. You won't be told who they are.",
    confirmLabel: "Hide & warn",
    icon: ShieldAlert,
  },
};

export function ReportActions({ reportId }: { reportId: string }) {
  const [state, act, pending] = useActionState(resolveReportAction, {});
  return (
    <ConfirmForm
      action={act}
      confirm={(submitter) => CONFIRM[submitter?.value ?? ""] ?? { title: "Are you sure?" }}
      className="flex flex-wrap items-center gap-2"
    >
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
    </ConfirmForm>
  );
}
