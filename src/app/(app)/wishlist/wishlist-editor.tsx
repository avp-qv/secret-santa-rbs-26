"use client";

import { ChevronDown, ChevronUp, EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { useActionState, useState, type FormEvent } from "react";
import { Select } from "@/components/select";
import { Badge, Button, FormMessage, inputClass } from "@/components/ui";
import { PRIORITY_LABELS, type Priority } from "@/lib/wishlist-labels";
import { addItemAction, deleteItemAction, moveItemAction, updateItemAction } from "./actions";

type Item = { id: string; text: string; priority: Priority; hidden: boolean };

const PRIORITY_TONE = { 1: "red", 2: "green", 3: "gold" } as const;

const PRIORITY_HINT = { 1: "Top of my list", 2: "I'd be happy to get it", 3: "If my Santa is stuck" } as const;
const PRIORITY_OPTIONS = ([1, 2, 3] as const).map((p) => ({
  value: String(p),
  label: PRIORITY_LABELS[p],
  hint: PRIORITY_HINT[p],
}));

type Values = { text?: string; priority?: string };

/**
 * Uncontrolled fields. After a failed submit React resets the form, so the
 * defaults come from what the server echoed back (`values`), then the saved item.
 * Callers key this on `values` so the priority's default is re-applied too.
 */
function ItemFields({ item, values }: { item?: Item; values?: Values }) {
  return (
    // items-end keeps both boxes on one line even if a label wraps.
    <div className="grid gap-3 sm:grid-cols-[1fr_13rem] sm:items-end">
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Your wish</span>
        <input
          name="text"
          defaultValue={values?.text ?? item?.text}
          maxLength={200}
          required
          placeholder="e.g. A good paperback thriller"
          className={`${inputClass} h-11`}
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold whitespace-nowrap">How much do you want it?</span>
        <Select name="priority" defaultValue={String(values?.priority ?? item?.priority ?? 2)} options={PRIORITY_OPTIONS} />
      </label>
    </div>
  );
}

export function AddItemForm() {
  const [state, action, pending] = useActionState(addItemAction, {});
  return (
    <form action={action} className="space-y-4">
      <ItemFields key={JSON.stringify(state.values ?? {})} values={state.values} />
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={pending}>
          <Plus className="size-4" aria-hidden />
          {pending ? "Adding…" : "Add to my wishlist"}
        </Button>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}

function confirmDelete(e: FormEvent<HTMLFormElement>) {
  if (!window.confirm("Delete this wish?")) e.preventDefault();
}

const iconButton =
  "inline-flex size-10 cursor-pointer items-center justify-center rounded-xl text-muted transition duration-200 ease-out-soft hover:bg-cream hover:text-ink active:scale-90 disabled:pointer-events-none disabled:opacity-30";

export function ItemRow({ item, index, isFirst, isLast, locked }: { item: Item; index: number; isFirst: boolean; isLast: boolean; locked: boolean }) {
  const [editing, setEditing] = useState(false);
  const [saved, save, saving] = useActionState(async (prev: Awaited<ReturnType<typeof updateItemAction>>, form: FormData) => {
    const result = await updateItemAction(prev, form);
    if (!result.error) setEditing(false);
    return result;
  }, {});
  const [moved, move, moving] = useActionState(moveItemAction, {});
  const [deleted, remove, deleting] = useActionState(deleteItemAction, {});
  const error = saved.error ?? moved.error ?? deleted.error;

  if (editing) {
    return (
      <li className="pop rounded-2xl border border-pine/30 bg-white p-4 shadow-[var(--shadow-soft)]">
        <form action={save} className="space-y-3">
          <input type="hidden" name="itemId" value={item.id} />
          <ItemFields key={JSON.stringify(saved.values ?? {})} item={item} values={saved.values} />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
            <Button type="button" variant="quiet" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <FormMessage error={saved.error} />
          </div>
        </form>
      </li>
    );
  }

  return (
    <li
      className={`rise group flex flex-wrap items-center gap-3 rounded-2xl border border-gold/30 bg-white px-4 py-3 transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:shadow-[var(--shadow-soft)] ${
        item.hidden ? "opacity-70" : ""
      }`}
      style={{ "--i": index } as React.CSSProperties}
    >
      <span aria-hidden className="font-script text-2xl text-gold-ink">
        {index + 1}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold break-words">{item.text}</p>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
          <Badge tone={PRIORITY_TONE[item.priority]}>{PRIORITY_LABELS[item.priority]}</Badge>
          {item.hidden && (
            <span className="inline-flex items-center gap-1 font-bold text-santa">
              <EyeOff className="size-3.5" aria-hidden /> Hidden by an admin
            </span>
          )}
        </p>
      </div>
      {!locked && (
        <div className="flex items-center">
          <form action={move}>
            <input type="hidden" name="itemId" value={item.id} />
            <button type="submit" name="direction" value="up" className={iconButton} disabled={isFirst || moving} aria-label={`Move “${item.text}” up`} title="Move up">
              <ChevronUp className="size-5" aria-hidden />
            </button>
          </form>
          <form action={move}>
            <input type="hidden" name="itemId" value={item.id} />
            <button type="submit" name="direction" value="down" className={iconButton} disabled={isLast || moving} aria-label={`Move “${item.text}” down`} title="Move down">
              <ChevronDown className="size-5" aria-hidden />
            </button>
          </form>
          <button type="button" className={iconButton} onClick={() => setEditing(true)} aria-label={`Edit “${item.text}”`} title="Edit">
            <Pencil className="size-4" aria-hidden />
          </button>
          <form action={remove} onSubmit={confirmDelete}>
            <input type="hidden" name="itemId" value={item.id} />
            <button type="submit" className={`${iconButton} hover:text-santa`} disabled={deleting} aria-label={`Delete “${item.text}”`} title="Delete">
              <Trash2 className="size-4" aria-hidden />
            </button>
          </form>
        </div>
      )}
      {error && (
        <div className="basis-full">
          <FormMessage error={error} />
        </div>
      )}
    </li>
  );
}
