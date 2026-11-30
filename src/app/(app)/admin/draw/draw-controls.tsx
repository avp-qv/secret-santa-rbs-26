"use client";

import { useActionState, type FormEvent } from "react";
import { Button, FormMessage } from "@/components/ui";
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
        <form action={act} className="max-w-md space-y-2 rounded-xl border border-santa/30 p-4">
          <p className="font-medium text-santa">Reset the draw</p>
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
              className="w-32 rounded-lg border border-muted/40 bg-white px-3 py-2"
            />
            <Button name="op" value="reset" variant="quiet" disabled={pending}>
              Reset
            </Button>
          </div>
        </form>
      )}

      {state === "locked" && (
        <p className="text-sm text-muted">
          The draw is locked for the gift exchange. If it truly has to be redone, request a reset under{" "}
          <a href="/admin/emergency" className="underline">
            Emergency access
          </a>{" "}
          (needs the other admin&apos;s approval).
        </p>
      )}

      <FormMessage error={result.error} success={result.success} />
    </div>
  );
}
