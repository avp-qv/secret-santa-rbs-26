"use client";

import { useActionState } from "react";
import { ChevronDown, UserPlus } from "lucide-react";
import { Button, Field, FormMessage } from "@/components/ui";
import { createAccountAction, type TempPasswordState } from "./actions";
import { TempPassword } from "./person-row";

/** For people who can't sign up themselves (e.g. after registration has closed). */
export function CreateAccountForm() {
  const [state, action, pending] = useActionState<TempPasswordState, FormData>(createAccountAction, {});
  return (
    <details className="group rounded-3xl border border-gold/35 bg-paper px-5 py-2 shadow-[var(--shadow-soft)] open:pb-5">
      <summary className="flex min-h-12 cursor-pointer list-none items-center gap-3 font-bold [&::-webkit-details-marker]:hidden">
        <span className="inline-flex size-9 items-center justify-center rounded-xl bg-santa text-white">
          <UserPlus className="size-4" aria-hidden />
        </span>
        <span className="mr-auto">Create an account for someone</span>
        <ChevronDown className="size-5 text-muted transition duration-200 group-open:rotate-180" aria-hidden />
      </summary>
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
