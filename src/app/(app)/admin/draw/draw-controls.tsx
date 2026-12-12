"use client";

import { useActionState } from "react";
import { Lock, PartyPopper, Shuffle, TriangleAlert, UserRoundX } from "lucide-react";
import { ConfirmForm } from "@/components/confirm-form";
import { Button, FormMessage, inputClass } from "@/components/ui";
import type { EventState } from "@/lib/server/event";
import { drawAction } from "./actions";

export function DrawControls({ state, activeCount, spunCount }: { state: EventState; activeCount: number; spunCount: number }) {
  const [result, act, pending] = useActionState(drawAction, {});

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        {state === "registration_open" && (
          <ConfirmForm
            action={act}
            confirm={{ title: "Close registration?", message: "Nobody new will be able to sign up.", confirmLabel: "Close registration", tone: "default", icon: UserRoundX }}
          >
            <Button name="op" value="close-registration" disabled={pending}>
              Close registration
            </Button>
          </ConfirmForm>
        )}
        {state === "registration_closed" && (
          <>
            <ConfirmForm
              action={act}
              confirm={{
                title: "Draw names now?",
                message: `Everyone in the draw (${activeCount} people) gets a secret Child.`,
                confirmLabel: "Draw names",
                tone: "default",
                icon: Shuffle,
              }}
            >
              <Button name="op" value="generate" disabled={pending || activeCount < 3}>
                Draw names ({activeCount} people)
              </Button>
            </ConfirmForm>
            <form action={act}>
              <Button name="op" value="reopen-registration" variant="quiet" disabled={pending}>
                Reopen registration
              </Button>
            </form>
          </>
        )}
        {state === "generated" && (
          <ConfirmForm
            action={act}
            confirm={{
              title: "Lock the draw?",
              message: "After this it can no longer be reset (except through Emergency Access).",
              confirmLabel: "Lock the draw",
              icon: Lock,
            }}
          >
            <Button name="op" value="lock" disabled={pending}>
              Lock the draw
            </Button>
          </ConfirmForm>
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
        <ConfirmForm
          action={act}
          confirm={{
            title: "Start the Big Reveal?",
            message: (
              <>
                Everyone will see <strong>every pairing</strong> and who wrote each hint. Spinning, messaging and new hints close.
                This can&apos;t be undone.
              </>
            ),
            confirmLabel: "Reveal everything",
            icon: PartyPopper,
            typeToConfirm: { value: "REVEAL", field: "confirmation", label: "Type REVEAL to confirm" },
          }}
          className="reveal-panel relative isolate overflow-hidden rounded-3xl bg-gradient-to-br from-santa to-berry p-5 text-cream shadow-[var(--shadow-lift)] sm:p-6"
        >
          <p className="flex items-center gap-2 font-script text-3xl leading-none text-gold">
            <PartyPopper className="size-6" aria-hidden /> The Big Reveal
          </p>
          <p className="mt-2 max-w-xl text-sm text-cream/90">
            Once everyone has their gifts, press the big button. Everyone&apos;s Reveal tab opens on the spot: who was whose Santa,
            who wrote every hint and the detective awards.
            {spunCount < activeCount && ` (${activeCount - spunCount} of ${activeCount} still haven't spun; they'll just find out with everyone else.)`}
          </p>
          <button
            name="op"
            value="reveal"
            disabled={pending}
            className="mt-4 inline-flex min-h-13 cursor-pointer items-center gap-2 rounded-2xl bg-gold px-6 text-lg font-bold text-pine-deep shadow-[var(--shadow-soft)] transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)] active:scale-[0.97] disabled:pointer-events-none disabled:opacity-55"
          >
            <PartyPopper className="size-5" aria-hidden /> Reveal the Secret Santas
          </button>
        </ConfirmForm>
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
