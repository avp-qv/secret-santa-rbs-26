"use client";

import { useActionState, useState } from "react";
import { CalendarClock, PartyPopper, ScrollText, type LucideIcon } from "lucide-react";
import { Button, FormMessage, inputClass } from "@/components/ui";
import { updateSettingsAction } from "./actions";

export type SettingsDefaults = {
  dates: { key: string; label: string; value: string }[];
  budgetInr: string;
  signupRequiresApproval: boolean;
  rulesMd: string;
  timelineMd: string;
  announcement: string;
};

type Tab = "dates" | "event" | "rules";
const TABS: { id: Tab; label: string; more?: string; icon: LucideIcon }[] = [
  { id: "dates", label: "Dates", icon: CalendarClock },
  { id: "event", label: "Event", icon: PartyPopper },
  { id: "rules", label: "Rules", more: " & timeline", icon: ScrollText },
];

const panelClass = "space-y-4 rounded-3xl border border-gold/35 bg-paper p-5 shadow-[var(--shadow-soft)] sm:p-6";

/**
 * One form split into tabs. Hidden panels stay in the form, so a single save
 * still sends every field.
 */
export function SettingsForm({ defaults }: { defaults: SettingsDefaults }) {
  const [state, action, pending] = useActionState(updateSettingsAction, {});
  const [tab, setTab] = useState<Tab>("dates");
  // After a failed save React resets the form; refill it with what was typed.
  const v = (key: string, fallback: string) => state.values?.[key] ?? fallback;

  return (
    <form action={action} key={JSON.stringify(state.values ?? {})} className="space-y-5">
      <div role="tablist" aria-label="Settings sections" className="rise flex w-full rounded-2xl border border-gold/40 bg-paper p-1 shadow-[var(--shadow-soft)] sm:inline-flex sm:w-auto">
        {TABS.map(({ id, label, more, icon: Icon }) => {
          const on = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              id={`tab-${id}`}
              aria-selected={on}
              aria-controls={`panel-${id}`}
              onClick={() => setTab(id)}
              className={`inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl px-3 text-sm font-bold whitespace-nowrap transition duration-200 ease-out-soft active:scale-[0.97] sm:flex-none sm:px-4 ${
                on ? "bg-pine text-cream shadow-[var(--shadow-soft)]" : "text-muted hover:bg-cream hover:text-ink"
              }`}
            >
              <Icon className="size-4" aria-hidden />
              {label}
              {more && <span className="hidden sm:inline">{more}</span>}
            </button>
          );
        })}
      </div>

      <section id="panel-dates" role="tabpanel" aria-labelledby="tab-dates" hidden={tab !== "dates"} className={`pop ${panelClass}`}>
        <div>
          <h2 className="text-lg font-bold">Dates (India time)</h2>
          <p className="text-sm text-muted">These drive the countdowns and the timeline. Leave a date empty to show “to be announced”.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {defaults.dates.map((d) => (
            <label key={d.key} className="block">
              <span className="mb-1.5 block text-sm font-semibold">{d.label}</span>
              <input type="datetime-local" name={d.key} defaultValue={v(d.key, d.value)} className={`${inputClass} min-h-11`} />
            </label>
          ))}
        </div>
      </section>

      <section id="panel-event" role="tabpanel" aria-labelledby="tab-event" hidden={tab !== "event"} className={`pop ${panelClass}`}>
        <h2 className="text-lg font-bold">Event</h2>
        <label className="block sm:w-56">
          <span className="mb-1.5 block text-sm font-semibold">Gift budget (₹)</span>
          <input name="budgetInr" inputMode="numeric" defaultValue={v("budgetInr", defaults.budgetInr)} placeholder="e.g. 1000" className={`${inputClass} min-h-11`} />
        </label>
        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl bg-cream/70 px-4 text-sm font-semibold">
          <input
            type="checkbox"
            name="signupRequiresApproval"
            defaultChecked={state.values ? state.values.signupRequiresApproval === "on" : defaults.signupRequiresApproval}
            className="size-4 accent-pine"
          />
          New sign-ups need approval from an admin
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Announcement banner</span>
          <textarea
            name="announcement"
            rows={3}
            maxLength={1000}
            defaultValue={v("announcement", defaults.announcement)}
            placeholder="Shown at the top of every page. Leave empty for none."
            className={inputClass}
          />
        </label>
      </section>

      <section id="panel-rules" role="tabpanel" aria-labelledby="tab-rules" hidden={tab !== "rules"} className={`pop ${panelClass}`}>
        <div>
          <h2 className="text-lg font-bold">Rules and timeline</h2>
          <p className="text-sm text-muted">
            Simple formatting: <code># Heading</code>, <code>- bullet</code>, <code>1. numbered</code>, <code>**bold**</code>.
          </p>
        </div>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Rules</span>
          <textarea name="rulesMd" rows={12} defaultValue={v("rulesMd", defaults.rulesMd)} className={`${inputClass} font-mono text-sm`} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Timeline notes</span>
          <textarea name="timelineMd" rows={6} defaultValue={v("timelineMd", defaults.timelineMd)} className={`${inputClass} font-mono text-sm`} />
        </label>
      </section>

      {/* One save for every tab, kept in reach while scrolling long text. */}
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center gap-4 rounded-2xl border border-gold/40 bg-paper/95 px-4 py-3 shadow-[var(--shadow-lift)] backdrop-blur">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save settings"}
        </Button>
        <p className="text-sm text-muted">Saves all three tabs.</p>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
