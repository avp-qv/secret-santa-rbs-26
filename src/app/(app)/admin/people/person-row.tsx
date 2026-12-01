"use client";

import { KeyRound, Trash2, UserMinus, UserPlus, UserX } from "lucide-react";
import { useActionState } from "react";
import { ConfirmForm, type ConfirmOptions } from "@/components/confirm-form";
import { Badge, Button, FormMessage } from "@/components/ui";
import { personAction, resetPasswordAction, type TempPasswordState } from "./actions";

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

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

export function TempPassword({ username, password }: { username: string; password: string }) {
  return (
    <div className="basis-full rounded-2xl border border-gold/40 bg-gold/15 p-3 text-sm">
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

  const opButton = (op: string, label: string, opts: { confirm?: ConfirmOptions; primary?: boolean } = {}) => (
    <ConfirmForm action={act} confirm={opts.confirm ?? null}>
      <input type="hidden" name="userId" value={person.id} />
      <Button name="op" value={op} variant={opts.primary ? "primary" : "quiet"} disabled={pending}>
        {label}
      </Button>
    </ConfirmForm>
  );

  return (
    <li className="flex flex-wrap items-center gap-2 px-4 py-3 transition-colors duration-200 hover:bg-cream/50 sm:px-5">
      <span
        aria-hidden
        className={`inline-flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
          person.status === "pending" ? "bg-gold/25 text-gold-ink" : person.status === "active" ? "bg-pine text-cream" : "bg-muted/15 text-muted"
        }`}
      >
        {initials(person.displayName)}
      </span>
      <div className="mr-auto min-w-44">
        <p className="font-bold">
          {person.displayName} {isSelf && <span className="font-semibold text-muted">(you)</span>}
        </p>
        <p className="flex flex-wrap items-center gap-1.5 text-sm text-muted">
          @{person.username}
          {person.role === "admin" && <Badge tone="green">admin</Badge>}
          {person.isRemote && <Badge tone="gold">remote</Badge>}
          {person.inDraw === true && <Badge tone="green">in the draw</Badge>}
          {person.inDraw === false && person.status === "active" && <Badge tone="red">not in the draw</Badge>}
        </p>
      </div>
      <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${statusStyle[person.status]}`}>{person.status}</span>

      {stage === "before" && (
        <>
          {person.status === "pending" && opButton("approve", "Approve", { primary: true })}
          {person.status === "disabled" && opButton("enable", "Enable")}
          {!protectedAccount &&
            person.status !== "disabled" &&
            opButton("disable", "Disable", {
              confirm: {
                title: `Disable ${person.displayName}?`,
                message: "They will be logged out and won't be in the draw. You can enable them again later.",
                confirmLabel: "Disable account",
                icon: UserX,
              },
            })}
        </>
      )}

      {stage === "during" && !person.inDraw &&
        opButton("late-join", "Add to draw", {
          primary: true,
          confirm: {
            title: `Add ${person.displayName} to the draw?`,
            message: "One existing Santa will get them as their new Child and will be asked to spin again.",
            confirmLabel: "Add to draw",
            tone: "default",
            icon: UserPlus,
          },
        })}
      {stage === "during" && person.inDraw && !protectedAccount &&
        opButton("drop-out", "Drop out", {
          confirm: {
            title: `Remove ${person.displayName} from the draw?`,
            message: "Their Santa gets a new Child and must spin again (they may already have bought a gift). Their account will be disabled.",
            confirmLabel: "Drop out",
            icon: UserMinus,
          },
        })}

      {!protectedAccount && !person.inDraw && (
        <ConfirmForm
          action={act}
          confirm={{
            title: `Delete ${person.displayName}?`,
            message: "Their account and wishlist are deleted for good. This can't be undone.",
            confirmLabel: "Delete for good",
            icon: Trash2,
            typeToConfirm: { value: person.username, field: "confirmUsername", label: `Type their username (${person.username}) to confirm` },
          }}
        >
          <input type="hidden" name="userId" value={person.id} />
          <Button name="op" value="delete" variant="quiet" disabled={pending}>
            Delete
          </Button>
        </ConfirmForm>
      )}

      {!isSelf && (
        <ConfirmForm
          action={resetAct}
          confirm={{
            title: `Reset ${person.displayName}'s password?`,
            message: "They will be logged out and must choose a new password. You'll get a one-time temporary password to share with them.",
            confirmLabel: "Reset password",
            tone: "default",
            icon: KeyRound,
          }}
        >
          <input type="hidden" name="userId" value={person.id} />
          <Button variant="quiet" disabled={resetting}>
            Reset password
          </Button>
        </ConfirmForm>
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
