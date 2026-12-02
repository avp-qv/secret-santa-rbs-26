"use client";

import { ChevronDown, ChevronUp, EyeOff, Link2, Pencil, Plus, Trash2, X } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { ConfirmForm } from "@/components/confirm-form";
import { GiftPeek } from "@/components/gift-peek";
import { Select } from "@/components/select";
import { Badge, Button, FormMessage, inputClass } from "@/components/ui";
import { WishLinks, WishNote, WishText } from "@/components/wish-details";
import { PRIORITY_LABELS, type Priority } from "@/lib/wishlist-labels";
import { MAX_LINKS, MAX_NOTE } from "@/lib/wishlist-links";
import { addItemAction, deleteItemAction, moveItemAction, updateItemAction } from "./actions";
import { addPictures, PictureField, pictures, type Pictures } from "./picture-field";

type Item = { id: string; text: string; priority: Priority; links: string[]; note: string | null; images: string[]; hidden: boolean };

/**
 * The pictures being edited, plus a ref so the form action (and the shrinking,
 * which finishes one picture at a time) always works on the latest value.
 */
function usePictures() {
  const [value, setValue] = useState<Pictures>(() => pictures());
  const ref = useRef(value);
  const update = (fn: (p: Pictures) => Pictures) => {
    ref.current = fn(ref.current);
    setValue(ref.current);
  };
  /** Starts over from the saved pictures, freeing any new previews. */
  const reset = (saved: string[] = []) => {
    for (const a of ref.current.added) URL.revokeObjectURL(a.url);
    update(() => pictures(saved));
  };
  return { value, update, reset, latest: () => ref.current };
}

const PRIORITY_TONE = { 1: "red", 2: "green", 3: "gold" } as const;

const PRIORITY_HINT = { 1: "Top of my list", 2: "I'd be happy to get it", 3: "If my Santa is stuck" } as const;
const PRIORITY_OPTIONS = ([1, 2, 3] as const).map((p) => ({
  value: String(p),
  label: PRIORITY_LABELS[p],
  hint: PRIORITY_HINT[p],
}));

type Values = Record<string, string | undefined>;

/** Up to MAX_LINKS link boxes, named link1…; empty boxes are ignored by the server. */
function LinkFields({ defaults }: { defaults: string[] }) {
  const [rows, setRows] = useState(() => (defaults.length ? defaults : [""]).map((value, key) => ({ key, value })));
  const addRow = () => setRows((rs) => [...rs, { key: Math.max(...rs.map((r) => r.key)) + 1, value: "" }]);

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm font-semibold">
        Where to buy it <span className="font-normal text-muted">(optional)</span>
      </legend>
      <p className="-mt-1 mb-2 text-xs text-muted">
        Paste up to {MAX_LINKS} shop links, e.g. the same shoes on Nike and Puma. Your Santa can pick whichever they like.
      </p>
      {rows.map((r, i) => (
        <div key={r.key} className="pop flex items-center gap-2">
          <label className="relative block flex-1">
            <span className="sr-only">Link {i + 1}</span>
            <Link2 className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
            <input
              name={`link${i + 1}`}
              type="text"
              inputMode="url"
              autoComplete="off"
              defaultValue={r.value}
              maxLength={2000}
              placeholder="https://…"
              className={`${inputClass} h-11 pl-10`}
            />
          </label>
          {rows.length > 1 && (
            <button
              type="button"
              onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
              className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted transition duration-200 ease-out-soft hover:bg-cream hover:text-santa active:scale-90"
              aria-label={`Remove link ${i + 1}`}
              title="Remove link"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>
      ))}
      {rows.length < MAX_LINKS && (
        <Button type="button" variant="quiet" size="sm" onClick={addRow}>
          <Plus className="size-4" aria-hidden /> Add another link
        </Button>
      )}
    </fieldset>
  );
}

/**
 * Uncontrolled fields. After a failed submit React resets the form, so the
 * defaults come from what the server echoed back (`values`), then the saved item.
 * Callers key this on `values` so the priority's default is re-applied too.
 */
function ItemFields({ item, values, picture }: { item?: Item; values?: Values; picture: ReturnType<typeof usePictures> }) {
  const links = values
    ? Array.from({ length: MAX_LINKS }, (_, i) => values[`link${i + 1}`] ?? "").filter(Boolean)
    : (item?.links ?? []);
  return (
    <div className="space-y-4">
      {/* items-end keeps both boxes on one line even if a label wraps. */}
      <div className="grid gap-3 sm:grid-cols-[1fr_13rem] sm:items-end">
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold">Your wish</span>
          <input
            name="text"
            defaultValue={values?.text ?? item?.text}
            maxLength={200}
            required
            placeholder="e.g. Running shoes, size 9"
            className={`${inputClass} h-11`}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-semibold whitespace-nowrap">How much do you want it?</span>
          <Select name="priority" defaultValue={String(values?.priority ?? item?.priority ?? 2)} options={PRIORITY_OPTIONS} />
        </label>
      </div>
      <LinkFields defaults={links} />
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">
          Note for your Santa <span className="font-normal text-muted">(optional)</span>
        </span>
        <textarea
          name="note"
          defaultValue={values?.note ?? item?.note ?? ""}
          maxLength={MAX_NOTE}
          rows={2}
          placeholder="e.g. Any colour except white. Either brand is fine!"
          className={`${inputClass} resize-y`}
        />
      </label>
      <PictureField saved={item?.images ?? []} value={picture.value} onChange={picture.update} />
    </div>
  );
}

export function AddItemForm() {
  // `round` remounts the fields after every submit: an error brings back what
  // was typed, a success starts over with one empty link box.
  type State = Awaited<ReturnType<typeof addItemAction>> & { round?: number };
  const picture = usePictures();
  const [state, action, pending] = useActionState(async (prev: State, form: FormData): Promise<State> => {
    addPictures(form, picture.latest(), []);
    const result = await addItemAction(prev, form);
    if (!result.error) picture.reset();
    return { ...result, round: (prev.round ?? 0) + 1 };
  }, {});
  return (
    <form action={action} className="space-y-4">
      <ItemFields key={state.round ?? 0} values={state.values} picture={picture} />
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={pending || picture.value.working > 0}>
          <Plus className="size-4" aria-hidden />
          {pending ? "Adding…" : "Add to my wishlist"}
        </Button>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}

const iconButton =
  "inline-flex size-10 cursor-pointer items-center justify-center rounded-xl text-muted transition duration-200 ease-out-soft hover:bg-cream hover:text-ink active:scale-90 disabled:pointer-events-none disabled:opacity-30";

export function ItemRow({ item, index, isFirst, isLast, locked }: { item: Item; index: number; isFirst: boolean; isLast: boolean; locked: boolean }) {
  const [editing, setEditing] = useState(false);
  const picture = usePictures();
  const [saved, save, saving] = useActionState(async (prev: Awaited<ReturnType<typeof updateItemAction>>, form: FormData) => {
    addPictures(form, picture.latest(), item.images);
    const result = await updateItemAction(prev, form);
    if (!result.error) {
      setEditing(false);
      picture.reset();
    }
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
          <ItemFields key={JSON.stringify(saved.values ?? {})} item={item} values={saved.values} picture={picture} />
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={saving || picture.value.working > 0}>
              {saving ? "Saving…" : "Save"}
            </Button>
            <Button
              type="button"
              variant="quiet"
              onClick={() => {
                picture.reset();
                setEditing(false);
              }}
            >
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
      className={`rise group flex flex-wrap items-start gap-x-3 gap-y-1 rounded-2xl border border-gold/30 bg-white px-4 py-3 transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:shadow-[var(--shadow-soft)] ${
        item.hidden ? "opacity-70" : ""
      }`}
      style={{ "--i": index } as React.CSSProperties}
    >
      <span aria-hidden className="w-4 shrink-0 font-script text-2xl leading-8 text-gold-ink">
        {index + 1}
      </span>
      {item.images.length > 0 && <GiftPeek images={item.images} title={item.text} variant="thumb" />}
      {/* At least 11rem wide: on a phone the buttons wrap onto their own line
          instead of squeezing the wish into a sliver. */}
      <div className="min-w-0 flex-1 basis-44 pt-1">
        <WishText text={item.text} />
        <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
          <Badge tone={PRIORITY_TONE[item.priority]}>{PRIORITY_LABELS[item.priority]}</Badge>
          {item.hidden && (
            <span className="inline-flex items-center gap-1 font-bold text-santa">
              <EyeOff className="size-3.5" aria-hidden /> Hidden by an admin
            </span>
          )}
        </p>
        <WishLinks links={item.links} />
        <WishNote note={item.note} />
      </div>
      {!locked && (
        <div className="ml-auto flex items-center">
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
          <button
            type="button"
            className={iconButton}
            onClick={() => {
              picture.reset(item.images);
              setEditing(true);
            }}
            aria-label={`Edit “${item.text}”`}
            title="Edit"
          >
            <Pencil className="size-4" aria-hidden />
          </button>
          <ConfirmForm
            action={remove}
            confirm={{
              title: "Delete this wish?",
              message: (
                <>
                  <span className="font-semibold text-ink">“{item.text.length > 80 ? `${item.text.slice(0, 80)}…` : item.text}”</span> will be
                  removed from your list, along with its links, note and pictures.
                </>
              ),
              confirmLabel: "Delete wish",
              icon: Trash2,
            }}
          >
            <input type="hidden" name="itemId" value={item.id} />
            <button type="submit" className={`${iconButton} hover:text-santa`} disabled={deleting} aria-label={`Delete “${item.text}”`} title="Delete">
              <Trash2 className="size-4" aria-hidden />
            </button>
          </ConfirmForm>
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
