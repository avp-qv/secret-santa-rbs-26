"use client";

import { useActionState } from "react";
import { Button, FormMessage } from "@/components/ui";
import { updateSettingsAction } from "./actions";

export type SettingsDefaults = {
  dates: { key: string; label: string; value: string }[];
  budgetInr: string;
  signupRequiresApproval: boolean;
  rulesMd: string;
  timelineMd: string;
  announcement: string;
};

const inputClass =
  "w-full rounded-lg border border-muted/40 bg-white px-3 py-2 outline-none focus:border-pine focus:ring-2 focus:ring-pine/30";

export function SettingsForm({ defaults }: { defaults: SettingsDefaults }) {
  const [state, action, pending] = useActionState(updateSettingsAction, {});
  // After a failed save React resets the form; refill it with what was typed.
  const v = (key: string, fallback: string) => state.values?.[key] ?? fallback;

  return (
    <form action={action} key={JSON.stringify(state.values ?? {})} className="space-y-8">
      <section className="space-y-3 rounded-2xl border border-gold/40 bg-paper p-5">
        <h2 className="text-lg font-semibold">Dates (India time)</h2>
        <p className="text-sm text-muted">These drive the countdowns and the timeline. Leave a date empty to show “to be announced”.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {defaults.dates.map((d) => (
            <label key={d.key} className="block">
              <span className="mb-1 block text-sm font-medium">{d.label}</span>
              <input type="datetime-local" name={d.key} defaultValue={v(d.key, d.value)} className={inputClass} />
            </label>
          ))}
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-gold/40 bg-paper p-5">
        <h2 className="text-lg font-semibold">Event</h2>
        <label className="block sm:w-48">
          <span className="mb-1 block text-sm font-medium">Gift budget (₹)</span>
          <input name="budgetInr" inputMode="numeric" defaultValue={v("budgetInr", defaults.budgetInr)} placeholder="e.g. 1000" className={inputClass} />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="signupRequiresApproval"
            defaultChecked={state.values ? state.values.signupRequiresApproval === "on" : defaults.signupRequiresApproval}
            className="size-4 accent-pine"
          />
          New sign-ups need approval from an admin
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Announcement banner</span>
          <textarea
            name="announcement"
            rows={2}
            maxLength={1000}
            defaultValue={v("announcement", defaults.announcement)}
            placeholder="Shown at the top of every page. Leave empty for none."
            className={inputClass}
          />
        </label>
      </section>

      <section className="space-y-3 rounded-2xl border border-gold/40 bg-paper p-5">
        <h2 className="text-lg font-semibold">Rules and timeline</h2>
        <p className="text-sm text-muted">
          Simple formatting: <code># Heading</code>, <code>- bullet</code>, <code>1. numbered</code>, <code>**bold**</code>.
        </p>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Rules</span>
          <textarea name="rulesMd" rows={10} defaultValue={v("rulesMd", defaults.rulesMd)} className={`${inputClass} font-mono text-sm`} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Timeline notes</span>
          <textarea name="timelineMd" rows={6} defaultValue={v("timelineMd", defaults.timelineMd)} className={`${inputClass} font-mono text-sm`} />
        </label>
      </section>

      <div className="flex items-center gap-4">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save settings"}
        </Button>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
