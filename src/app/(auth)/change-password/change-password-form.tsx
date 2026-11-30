"use client";

import { useActionState } from "react";
import { Button, Field, FormMessage } from "@/components/ui";
import { changePasswordAction } from "../actions";

export function ChangePasswordForm() {
  const [state, action, pending] = useActionState(changePasswordAction, {});
  return (
    <form action={action} className="space-y-4">
      <Field label="Current password" name="currentPassword" type="password" autoComplete="current-password" required />
      <Field label="New password" name="newPassword" type="password" autoComplete="new-password" minLength={8} maxLength={128} hint="At least 8 characters." required />
      <Field label="Confirm new password" name="confirmPassword" type="password" autoComplete="new-password" required />
      <FormMessage error={state.error} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Saving…" : "Save new password"}
      </Button>
    </form>
  );
}
