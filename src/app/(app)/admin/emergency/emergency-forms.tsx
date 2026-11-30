"use client";

import { useActionState, useEffect, useState } from "react";
import { Button, FormMessage } from "@/components/ui";
import { decideAction, emergencyResetAction, requestAccessAction, viewAction, type RevealState } from "./actions";

const inputClass =
  "w-full rounded-lg border border-muted/40 bg-white px-3 py-2 outline-none focus:border-pine focus:ring-2 focus:ring-pine/30";

export function RequestForm({ people, phrase, canReset }: { people: { id: string; name: string }[]; phrase: string; canReset: boolean }) {
  const [state, action, pending] = useActionState(requestAccessAction, {});
  const v = state.values;
  return (
    <form action={action} key={JSON.stringify(v ?? {})} className="space-y-4">
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">What do you need?</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="scope" value="child" defaultChecked={!v || v.scope === "child"} className="accent-santa" />
          Who this person is buying for (their Child)
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="scope" value="santa" defaultChecked={v?.scope === "santa"} className="accent-santa" />
          Who is buying for this person (their Santa)
        </label>
        {canReset && (
          <label className="flex items-center gap-2">
            <input type="radio" name="scope" value="reset" defaultChecked={v?.scope === "reset"} className="accent-santa" />
            Reset the locked draw (no person needed)
          </label>
        )}
      </fieldset>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Person</span>
        <select name="targetId" defaultValue={v?.targetId ?? ""} className={inputClass}>
          <option value="">Choose…</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Reason (recorded in the audit log)</span>
        <textarea name="reason" rows={2} maxLength={500} required defaultValue={v?.reason} className={inputClass} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">
          Type: <q className="font-normal italic">{phrase}</q>
        </span>
        <input name="confirmation" autoComplete="off" required className={inputClass} />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          Request emergency access
        </Button>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}

export function DecideButtons({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(decideAction, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="requestId" value={requestId} />
      <Button name="decision" value="approve" disabled={pending}>
        Approve
      </Button>
      <Button name="decision" value="reject" variant="quiet" disabled={pending}>
        Reject
      </Button>
      <FormMessage error={state.error} success={state.success} />
    </form>
  );
}

function useSecondsLeft(until: Date | undefined): number {
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!until) return;
    const tick = () => setLeft(Math.max(0, Math.round((new Date(until).getTime() - Date.now()) / 1000)));
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [until]);
  return left;
}

/**
 * Shows the single answer in memory only, with a countdown; it disappears when
 * the 10-minute window ends (the server refuses after that anyway).
 */
export function RevealPanel({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState<RevealState, FormData>(viewAction, {});
  const [hidden, setHidden] = useState(false);
  const r = state.revealed;
  const left = useSecondsLeft(r?.expiresAt);
  const visible = r && !hidden && left > 0;

  return (
    <div className="space-y-2">
      {visible ? (
        <div className="rounded-lg border border-santa/40 bg-santa/5 p-3">
          <p>
            {r.scope === "child" ? (
              <>
                <strong>{r.targetName}</strong> is Secret Santa for <strong>{r.answerName}</strong>.
              </>
            ) : (
              <>
                <strong>{r.targetName}</strong>&apos;s Secret Santa is <strong>{r.answerName}</strong>.
              </>
            )}
          </p>
          <p className="mt-1 text-xs text-muted">
            Disappears in {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}. Don&apos;t write it down or share it beyond what&apos;s needed.
          </p>
          <button type="button" onClick={() => setHidden(true)} className="mt-1 text-xs underline">
            Hide now
          </button>
        </div>
      ) : (
        <form action={action} onSubmit={() => setHidden(false)}>
          <input type="hidden" name="requestId" value={requestId} />
          <Button type="submit" disabled={pending}>
            {r ? "Show again" : "Reveal"}
          </Button>
        </form>
      )}
      <FormMessage error={state.error} />
    </div>
  );
}

export function EmergencyResetForm({ requestId }: { requestId: string }) {
  const [state, action, pending] = useActionState(emergencyResetAction, {});
  if (state.success) return <FormMessage success={state.success} />;
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="requestId" value={requestId} />
      <input name="confirmation" autoComplete="off" aria-label="Type RESET to confirm" placeholder="Type RESET" className="w-32 rounded-lg border border-muted/40 bg-white px-3 py-2" />
      <Button type="submit" disabled={pending}>
        Reset the draw
      </Button>
      <FormMessage error={state.error} />
    </form>
  );
}
