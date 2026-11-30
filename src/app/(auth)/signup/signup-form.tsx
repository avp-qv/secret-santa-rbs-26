"use client";

import { useActionState } from "react";
import { Button, Field, FormMessage } from "@/components/ui";
import { signupAction } from "../actions";

export function SignupForm() {
  const [state, action, pending] = useActionState(signupAction, {});
  return (
    <form action={action} className="space-y-4">
      <Field label="Your name" name="displayName" defaultValue={state.values?.displayName} autoComplete="name" maxLength={60} hint="Shown to everyone, e.g. on wishlists." required />
      <Field
        label="Username"
        name="username"
        defaultValue={state.values?.username}
        autoComplete="username"
        autoCapitalize="none"
        spellCheck={false}
        minLength={3}
        maxLength={32}
        pattern="[A-Za-z0-9][A-Za-z0-9._\-]{2,31}"
        hint="You'll use this to log in. Letters, numbers, dot, dash, underscore."
        required
      />
      <Field label="Password" name="password" type="password" autoComplete="new-password" minLength={8} maxLength={128} hint="At least 8 characters." required />
      <Field label="Confirm password" name="confirmPassword" type="password" autoComplete="new-password" required />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="isRemote" defaultChecked={state.values?.isRemote === "on"} className="size-4 accent-pine" />
        I work remotely / won&apos;t be in the office for the exchange
      </label>
      <FormMessage error={state.error} />
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? "Creating account…" : "Create account"}
      </Button>
    </form>
  );
}
