"use client";

import { useActionState, type FormEvent } from "react";
import { Button, FormMessage } from "@/components/ui";
import { personAction, resetPasswordAction, type TempPasswordState } from "./actions";

type Person = {
  id: string;
  username: string;
  displayName: string;
  role: "participant" | "admin";
  status: "pending" | "active" | "disabled";
  isRemote: boolean;
  inDraw: boolean | null;
};

/** before: names not drawn yet; during: drawn or locked; after: revealed. */
export type Stage = "before" | "during" | "after";

const statusStyle = {
  pending: "bg-gold/20 text-ink",
  active: "bg-pine/10 text-pine",
  disabled: "bg-muted/15 text-muted",
};

function confirmFirst(message: string) {
  return (e: FormEvent<HTMLFormElement>) => {
    if (!window.confirm(message)) e.preventDefault();
  };
}

export function TempPassword({ username, password }: { username: string; password: string }) {
  return (
    <div className="basis-full rounded-lg bg-gold/15 p-3 text-sm">
      Temporary password for @{username}:{" "}
      <code className="rounded bg-white px-2 py-0.5 font-mono text-base select-all">{password}</code>
      <p className="mt-1 text-muted">Share it privately. It is shown only once and must be changed at their next login.</p>
    </div>
  );
}

export function PersonRow({ person, isSelf, stage }: { person: Person; isSelf: boolean; stage: Stage }) {
  const [state, act, pending] = useActionState(personAction, {});
  const [reset, resetAct, resetting] = useActionState<TempPasswordState, FormData>(resetPasswordAction, {});
  const protectedAccount = isSelf || person.role === "admin";

  const opButton = (op: string, label: string, opts: { confirm?: string; primary?: boolean } = {}) => (
    <form action={act} onSubmit={opts.confirm ? confirmFirst(opts.confirm) : undefined}>
      <input type="hidden" name="userId" value={person.id} />
      <Button name="op" value={op} variant={opts.primary ? "primary" : "quiet"} disabled={pending}>
        {label}
      </Button>
    </form>
  );

  const onDelete = (e: FormEvent<HTMLFormElement>) => {
    const typed = window.prompt(`Delete ${person.displayName}'s account and wishlist for good? Type their username (${person.username}) to confirm.`);
    if (typed === null) {
      e.preventDefault();
      return;
    }
    (e.currentTarget.elements.namedItem("confirmUsername") as HTMLInputElement).value = typed;
  };

  return (
    <li className="flex flex-wrap items-center gap-2 px-4 py-3">
      <div className="mr-auto min-w-48">
        <p className="font-medium">
          {person.displayName} {isSelf && <span className="text-muted">(you)</span>}
        </p>
        <p className="text-sm text-muted">
          @{person.username}
          {person.role === "admin" && " · admin"}
          {person.isRemote && " · remote"}
          {person.inDraw === true && " · in the draw"}
          {person.inDraw === false && person.status === "active" && " · not in the draw"}
        </p>
      </div>
      <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusStyle[person.status]}`}>{person.status}</span>

      {stage === "before" && (
        <>
          {person.status === "pending" && opButton("approve", "Approve", { primary: true })}
          {person.status === "disabled" && opButton("enable", "Enable")}
          {!protectedAccount &&
            person.status !== "disabled" &&
            opButton("disable", "Disable", { confirm: `Disable ${person.displayName}? They will be logged out and won't be in the draw.` })}
        </>
      )}

      {stage === "during" && !person.inDraw &&
        opButton("late-join", "Add to draw", {
          primary: true,
          confirm: `Add ${person.displayName} to the draw? One existing Santa will get them as their new Child and will be asked to spin again.`,
        })}
      {stage === "during" && person.inDraw && !protectedAccount &&
        opButton("drop-out", "Drop out", {
          confirm: `Remove ${person.displayName} from the draw? Their Santa gets a new Child and must spin again (they may already have bought a gift). Their account will be disabled.`,
        })}

      {!protectedAccount && !person.inDraw && (
        <form action={act} onSubmit={onDelete}>
          <input type="hidden" name="userId" value={person.id} />
          <input type="hidden" name="confirmUsername" />
          <Button name="op" value="delete" variant="quiet" disabled={pending}>
            Delete
          </Button>
        </form>
      )}

      {!isSelf && (
        <form
          action={resetAct}
          onSubmit={confirmFirst(`Reset ${person.displayName}'s password? They will be logged out and must choose a new password.`)}
        >
          <input type="hidden" name="userId" value={person.id} />
          <Button variant="quiet" disabled={resetting}>
            Reset password
          </Button>
        </form>
      )}

      {(state.error || state.success || reset.error) && (
        <div className="basis-full">
          <FormMessage error={state.error ?? reset.error} success={state.success} />
        </div>
      )}
      {reset.tempPassword && reset.username && <TempPassword username={reset.username} password={reset.tempPassword} />}
    </li>
  );
}
