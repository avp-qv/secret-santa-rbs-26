"use client";

import { useActionState } from "react";
import { Button, Field, FormMessage } from "@/components/ui";
import { createAccountAction, type TempPasswordState } from "./actions";
import { TempPassword } from "./person-row";

/** For people who can't sign up themselves (e.g. after registration has closed). */
export function CreateAccountForm() {
  const [state, action, pending] = useActionState<TempPasswordState, FormData>(createAccountAction, {});
  return (
    <details className="rounded-2xl border border-gold/40 bg-paper p-5">
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Create an account for someone</summary>
      <form action={action} key={JSON.stringify(state.values ?? {})} className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Their name" name="displayName" defaultValue={state.values?.displayName} maxLength={60} required />
        <Field label="Username" name="username" defaultValue={state.values?.username} autoCapitalize="none" spellCheck={false} required />
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="isRemote" defaultChecked={state.values?.isRemote === "on"} className="size-4 accent-pine" />
          Works remotely
        </label>
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" disabled={pending}>
            {pending ? "Creating…" : "Create account"}
          </Button>
          <FormMessage error={state.error} />
        </div>
        <p className="text-sm text-muted sm:col-span-2">
          The account starts as pending. Approve it (before the draw) or use “Add to draw” (after).
        </p>
        {state.tempPassword && state.username && <TempPassword username={state.username} password={state.tempPassword} />}
      </form>
    </details>
  );
}
