"use client";

import { useActionState, useState } from "react";
import { ConfirmForm } from "@/components/confirm-form";
import { Select } from "@/components/select";
import { Button, FormMessage, inputClass as baseInput } from "@/components/ui";
import type { Poll } from "@/lib/server/polls";
import { addOptionAction, removeOptionAction, updateOptionAction, updateVotingAction } from "./actions";

const inputClass = `${baseInput} min-h-11`;

const STATUS_OPTIONS = [
  { value: "not_started", label: "Not started", hint: "People can't vote yet" },
  { value: "open", label: "Open", hint: "Everyone can vote now" },
  { value: "closed", label: "Closed", hint: "Votes are final" },
];
const VISIBILITY_OPTIONS = [
  { value: "after_close", label: "Everyone, once voting closes" },
  { value: "after_vote", label: "People who voted (everyone after close)" },
  { value: "hidden", label: "Only admins" },
];

const PLACEHOLDER: Record<Poll, { label: string; description: string }> = {
  dinner: { label: "e.g. Biryani place", description: "Area, cuisine, price range…" },
  activity: { label: "e.g. Bowling alley", description: "Where, what you'll do, rough cost…" },
};

export function AddOptionForm({ poll }: { poll: Poll }) {
  const [state, action, pending] = useActionState(addOptionAction, {});
  return (
    <form action={action} key={JSON.stringify(state.values ?? {})} className="grid gap-3 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
      <input type="hidden" name="poll" value={poll} />
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Option</span>
        <input name="label" maxLength={80} required defaultValue={state.values?.label} placeholder={PLACEHOLDER[poll].label} className={inputClass} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Details (optional)</span>
        <input name="description" maxLength={300} defaultValue={state.values?.description} placeholder={PLACEHOLDER[poll].description} className={inputClass} />
      </label>
      <Button type="submit" disabled={pending}>
        Add
      </Button>
      <div className="sm:col-span-3">
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}

export function OptionRow({ poll, option, votes }: { poll: Poll; option: { id: string; label: string; description: string }; votes: number }) {
  const [editing, setEditing] = useState(false);
  const [saved, save, saving] = useActionState(async (prev: Awaited<ReturnType<typeof updateOptionAction>>, form: FormData) => {
    const result = await updateOptionAction(prev, form);
    if (!result.error) setEditing(false);
    return result;
  }, {});
  const [removed, remove, removing] = useActionState(removeOptionAction, {});
  const confirmRemove = {
    title: `Remove “${option.label}”?`,
    message: votes > 0 ? `Its ${votes} vote${votes === 1 ? "" : "s"} will be cleared, and those people can vote again.` : "Nobody has voted for it yet.",
    confirmLabel: "Remove option",
  };

  if (editing) {
    return (
      <li className="px-4 py-3">
        <form action={save} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto_auto] sm:items-center">
          <input type="hidden" name="poll" value={poll} />
          <input type="hidden" name="optionId" value={option.id} />
          <input name="label" defaultValue={option.label} maxLength={80} required aria-label="Option" className={inputClass} />
          <input name="description" defaultValue={option.description} maxLength={300} aria-label="Details" className={inputClass} />
          <Button type="submit" disabled={saving}>
            Save
          </Button>
          <Button type="button" variant="quiet" onClick={() => setEditing(false)}>
            Cancel
          </Button>
          <div className="sm:col-span-4">
            <FormMessage error={saved.error} />
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="flex flex-wrap items-center gap-3 px-4 py-3">
      <div className="mr-auto">
        <p className="font-medium">{option.label}</p>
        {option.description && <p className="text-sm text-muted">{option.description}</p>}
      </div>
      <span className="text-sm text-muted">
        {votes} vote{votes === 1 ? "" : "s"}
      </span>
      <Button type="button" variant="quiet" onClick={() => setEditing(true)}>
        Edit
      </Button>
      <ConfirmForm action={remove} confirm={confirmRemove}>
        <input type="hidden" name="poll" value={poll} />
        <input type="hidden" name="optionId" value={option.id} />
        <Button type="submit" variant="quiet" disabled={removing}>
          Remove
        </Button>
      </ConfirmForm>
      {removed.error && (
        <div className="basis-full">
          <FormMessage error={removed.error} />
        </div>
      )}
    </li>
  );
}

export function VotingForm({
  poll,
  status,
  closesAt,
  visibility,
}: {
  poll: Poll;
  status: string;
  closesAt: string;
  visibility: string;
}) {
  const [state, action, pending] = useActionState(updateVotingAction, {});
  const v = (k: string, fallback: string) => state.values?.[k] ?? fallback;
  return (
    <form action={action} key={JSON.stringify(state.values ?? {})} className="grid gap-3 md:grid-cols-3 md:items-end">
      <input type="hidden" name="poll" value={poll} />
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Voting</span>
        <Select name="status" defaultValue={v("status", status)} options={STATUS_OPTIONS} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Closes automatically at (India time)</span>
        <input type="datetime-local" name="closesAt" defaultValue={v("closesAt", closesAt)} className={inputClass} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Who sees results</span>
        <Select name="visibility" defaultValue={v("visibility", visibility)} options={VISIBILITY_OPTIONS} />
      </label>
      <div className="flex items-center gap-3 md:col-span-3">
        <Button type="submit" disabled={pending}>
          Save voting settings
        </Button>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
