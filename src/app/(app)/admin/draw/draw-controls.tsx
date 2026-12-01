"use client";

import { useActionState, type FormEvent } from "react";
import { Lock, TriangleAlert } from "lucide-react";
import { Button, FormMessage, inputClass } from "@/components/ui";
import type { EventState } from "@/lib/server/event";
import { drawAction } from "./actions";

function confirmFirst(message: string) {
  return (e: FormEvent<HTMLFormElement>) => {
    if (!window.confirm(message)) e.preventDefault();
  };
}

export function DrawControls({ state, activeCount, spunCount }: { state: EventState; activeCount: number; spunCount: number }) {
  const [result, act, pending] = useActionState(drawAction, {});

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        {state === "registration_open" && (
          <form action={act} onSubmit={confirmFirst("Close registration? Nobody new will be able to sign up.")}>
            <Button name="op" value="close-registration" disabled={pending}>
              Close registration
            </Button>
          </form>
        )}
        {state === "registration_closed" && (
          <>
            <form action={act} onSubmit={confirmFirst(`Draw names for ${activeCount} people now?`)}>
              <Button name="op" value="generate" disabled={pending || activeCount < 3}>
                Draw names ({activeCount} people)
              </Button>
            </form>
            <form action={act}>
              <Button name="op" value="reopen-registration" variant="quiet" disabled={pending}>
                Reopen registration
              </Button>
            </form>
          </>
        )}
        {state === "generated" && (
          <form
            action={act}
            onSubmit={confirmFirst("Lock the draw? After this it can no longer be reset (except through Emergency Access).")}
          >
            <Button name="op" value="lock" disabled={pending}>
              Lock the draw
            </Button>
          </form>
        )}
      </div>

      {state === "generated" && (
        <form action={act} className="max-w-lg space-y-2 rounded-2xl border border-santa/30 bg-santa/5 p-4">
          <p className="flex items-center gap-2 font-bold text-santa">
            <TriangleAlert className="size-4" aria-hidden /> Danger zone: reset the draw
          </p>
          <p className="text-sm text-muted">
            Throws the draw away so names can be drawn again.
            {spunCount > 0 && ` ${spunCount} ${spunCount === 1 ? "person has" : "people have"} already seen their Child.`}
            {" "}Type <strong>RESET</strong> to confirm.
          </p>
          <div className="flex gap-2">
            <input
              name="confirmation"
              autoComplete="off"
              aria-label="Type RESET to confirm"
              className={`${inputClass} min-h-11 max-w-36`}
            />
            <Button name="op" value="reset" variant="quiet" disabled={pending}>
              Reset
            </Button>
          </div>
        </form>
      )}

      {state === "locked" && (
        <p className="flex items-start gap-2 rounded-2xl bg-pine/5 p-3 text-sm text-muted">
          <Lock className="mt-0.5 size-4 shrink-0 text-pine" aria-hidden />
          <span>
            The draw is locked for the gift exchange. If it truly has to be redone, request a reset under{" "}
            <a href="/admin/emergency" className="font-bold underline">
              Emergency access
            </a>{" "}
            (needs the other admin&apos;s approval).
          </span>
        </p>
      )}

      <FormMessage error={result.error} success={result.success} />
    </div>
  );
}
