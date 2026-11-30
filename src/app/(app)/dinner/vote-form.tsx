"use client";

import { Check } from "lucide-react";
import { useActionState } from "react";
import { Button, FormMessage } from "@/components/ui";
import type { Poll } from "@/lib/server/polls";
import { voteAction } from "./actions";

type Option = { id: string; label: string; description: string };

export function VoteForm({ poll, options, myVote }: { poll: Poll; options: Option[]; myVote: string | null }) {
  const [state, action, pending] = useActionState(voteAction, {});
  return (
    // Keyed on the saved vote so the selection re-syncs after React resets the form.
    <form action={action} key={myVote ?? "none"} className="space-y-4">
      <input type="hidden" name="poll" value={poll} />
      <fieldset className="grid gap-3 sm:grid-cols-2">
        <legend className="sr-only">{poll === "dinner" ? "Choose a dinner option" : "Choose a team activity"}</legend>
        {options.map((o, i) => (
          <label
            key={o.id}
            className="rise group relative flex min-h-20 cursor-pointer items-start gap-3 rounded-2xl border-2 border-gold/30 bg-white px-4 py-3.5 transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:border-pine/40 hover:shadow-[var(--shadow-soft)] has-[:checked]:border-santa has-[:checked]:bg-santa/5 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-gold/40"
            style={{ "--i": i } as React.CSSProperties}
          >
            <input type="radio" name="optionId" value={o.id} defaultChecked={o.id === myVote} required className="peer sr-only" />
            <span
              aria-hidden
              className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-muted/40 text-transparent transition duration-200 peer-checked:scale-110 peer-checked:border-santa peer-checked:bg-santa peer-checked:text-white"
            >
              <Check className="size-3.5" strokeWidth={3} />
            </span>
            <span>
              <span className="block font-bold">{o.label}</span>
              {o.description && <span className="block text-sm text-muted">{o.description}</span>}
              {o.id === myVote && <span className="mt-1 block text-xs font-bold text-santa">Your vote</span>}
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : myVote ? "Change my vote" : "Vote"}
        </Button>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
