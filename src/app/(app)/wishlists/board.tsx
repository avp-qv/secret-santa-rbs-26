"use client";

import { EyeOff, Lock, LockOpen, Search, Plane } from "lucide-react";
import { useActionState, useDeferredValue, useState } from "react";
import { ConfirmForm, type ConfirmOptions } from "@/components/confirm-form";
import { GiftPeek } from "@/components/gift-peek";
import { Badge, Button, FormMessage, inputClass } from "@/components/ui";
import { WishLinks, WishNote, WishText } from "@/components/wish-details";
import { PRIORITY_LABELS, type Priority } from "@/lib/wishlist-labels";
import { setItemHiddenAction, setWishlistLockedAction } from "./actions";

type Entry = {
  username: string;
  displayName: string;
  isRemote: boolean;
  isMe: boolean;
  items: { id: string; text: string; priority: Priority; links: string[]; note: string | null; images: string[]; hidden: boolean }[];
};

const PRIORITY_TONE = { 1: "red", 2: "green", 3: "gold" } as const;
const AVATAR = ["bg-santa text-white", "bg-pine text-cream", "bg-gold text-pine-deep", "bg-pine-light text-cream"];

export function LockToggle({ locked }: { locked: boolean }) {
  const [state, action, pending] = useActionState(setWishlistLockedAction, {});
  const confirm: ConfirmOptions = locked
    ? { title: "Unlock wishlists?", message: "Everyone will be able to edit their wishes again.", confirmLabel: "Unlock", tone: "default", icon: LockOpen }
    : { title: "Lock all wishlists?", message: "Nobody will be able to add, edit or delete wishes until you unlock them.", confirmLabel: "Lock wishlists", icon: Lock };
  return (
    <ConfirmForm action={action} confirm={confirm} className="flex items-center gap-3">
      <input type="hidden" name="locked" value={String(!locked)} />
      <Button type="submit" variant="quiet" disabled={pending}>
        {locked ? <LockOpen className="size-4" aria-hidden /> : <Lock className="size-4" aria-hidden />}
        {locked ? "Unlock wishlists" : "Lock wishlists"}
      </Button>
      <FormMessage error={state.error} />
    </ConfirmForm>
  );
}

function HideToggle({ itemId, hidden }: { itemId: string; hidden: boolean }) {
  const [state, action, pending] = useActionState(setItemHiddenAction, {});
  const confirm: ConfirmOptions | null = hidden
    ? null
    : { title: "Hide this wish?", message: "It disappears for everyone else. The owner will see that an admin hid it.", confirmLabel: "Hide wish", icon: EyeOff };
  return (
    <ConfirmForm action={action} confirm={confirm} className="inline">
      <input type="hidden" name="itemId" value={itemId} />
      <input type="hidden" name="hidden" value={String(!hidden)} />
      <button type="submit" disabled={pending} className="cursor-pointer text-xs font-bold text-muted underline decoration-dotted hover:text-santa">
        {hidden ? "Unhide" : "Hide"}
      </button>
      {state.error && <span className="ml-2 text-xs text-santa">{state.error}</span>}
    </ConfirmForm>
  );
}

/** Everyone's lists in one place, with an instant name filter (all in the browser, nothing logged). */
export function Board({ entries, isAdmin }: { entries: Entry[]; isAdmin: boolean }) {
  const [query, setQuery] = useState("");
  const q = useDeferredValue(query.trim().toLowerCase());
  const shown = q ? entries.filter((e) => e.displayName.toLowerCase().includes(q)) : entries;

  return (
    <div className="space-y-5">
      <label className="rise relative block max-w-sm" style={{ "--i": 1 } as React.CSSProperties}>
        <span className="sr-only">Find a person</span>
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted" aria-hidden />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a person…" className={`${inputClass} min-h-11 pl-10`} />
      </label>

      {shown.length === 0 && <p className="text-muted">Nobody matches “{query}”.</p>}

      <div className="columns-1 gap-4 md:columns-2 xl:columns-3 [&>*]:mb-4">
        {shown.map((p, i) => {
          const initials = p.displayName
            .split(" ")
            .map((w) => w[0])
            .join("")
            .slice(0, 2)
            .toUpperCase();
          return (
            <section
              key={p.username}
              aria-labelledby={`h-${p.username}`}
              className="rise break-inside-avoid rounded-3xl border border-gold/35 bg-paper p-5 shadow-[var(--shadow-soft)] transition duration-300 ease-out-soft hover:-translate-y-1 hover:shadow-[var(--shadow-lift)]"
              style={{ "--i": Math.min(i, 8) } as React.CSSProperties}
            >
              <div className="flex items-center gap-3">
                <span className={`inline-flex size-11 shrink-0 items-center justify-center rounded-2xl font-bold ${AVATAR[i % AVATAR.length]}`} aria-hidden>
                  {initials}
                </span>
                <div className="min-w-0">
                  <h2 id={`h-${p.username}`} className="truncate text-lg font-bold">
                    {p.displayName}
                    {p.isMe && <span className="ml-2 text-sm font-semibold text-muted">(you)</span>}
                  </h2>
                  {p.isRemote && (
                    <p className="flex items-center gap-1 text-xs text-muted">
                      <Plane className="size-3" aria-hidden /> Working remotely
                    </p>
                  )}
                </div>
              </div>
              {p.items.length === 0 ? (
                <p className="mt-4 text-sm text-muted">No ideas yet.</p>
              ) : (
                <ol className="mt-4 space-y-2">
                  {p.items.map((item) => (
                    <li key={item.id} className={`rounded-2xl bg-white px-3 py-2.5 ${item.hidden ? "opacity-60" : ""}`}>
                      <WishText text={item.text} />
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
                        <Badge tone={PRIORITY_TONE[item.priority]}>{PRIORITY_LABELS[item.priority]}</Badge>
                        {item.hidden && <span className="text-xs font-bold text-santa">Hidden by an admin</span>}
                        {isAdmin && <HideToggle itemId={item.id} hidden={item.hidden} />}
                      </div>
                      <WishLinks links={item.links} />
                      <WishNote note={item.note} />
                      {item.images.length > 0 && <GiftPeek images={item.images} title={item.text} />}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
