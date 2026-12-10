"use client";

import Link from "next/link";
import { ChevronDown, EyeOff, HatGlasses, Lock, Plus, Sparkles, Trash2, X } from "lucide-react";
import { useActionState, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ConfirmForm } from "@/components/confirm-form";
import { Select } from "@/components/select";
import { Button, FormMessage } from "@/components/ui";
import { formatHourWindowIST } from "@/lib/format";
import type { HintPosting, MyHint } from "@/lib/server/hints";
import { deleteHintAction, dropHintAction } from "./actions";
import { MentionText, MentionTextarea, useMembers } from "./mentions-ui";

const HINT_MAX = 250;

const CLOSED: Record<Exclude<HintPosting, { open: true }>["reason"], { title: string; body: React.ReactNode }> = {
  not_drawn: { title: "Not yet!", body: "Hints open once names are drawn. Check back soon." },
  not_in_draw: { title: "You're not in this draw", body: "So there's no Child to drop hints for. Please talk to Sai or Alan." },
  spin_first: {
    title: "Spin first",
    body: (
      <>
        <Link href="/mission" className="font-bold text-santa underline">
          Spin the wheel on My Mission
        </Link>{" "}
        to find out who you&apos;re Santa for. Then come back and drop them a clue.
      </>
    ),
  },
  closed: { title: "The board is closed", body: "The Big Reveal has happened, so no new hints. The comments are still open!" },
};

/** "+ Drop a Hint": opens the posting dialog. A success closes it and shows a toast; the board refreshes itself. */
export function DropHint({ posting, mine }: { posting: HintPosting; mine: MyHint[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [state, action, pending] = useActionState(dropHintAction, {});
  // Every result remounts the form: empty after a success, the typed text after an error.
  const [seen, setSeen] = useState(state);
  const [round, setRound] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  if (seen !== state) {
    setSeen(state);
    setRound((r) => r + 1);
    if (state.success) setToast(state.success);
  }

  useEffect(() => {
    if (state.success) dialog.current?.close();
  }, [state]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <>
      <Button size="lg" onClick={() => dialog.current?.showModal()} className="shadow-[var(--shadow-lift)]">
        <Plus className="size-5" aria-hidden /> Drop a Hint
      </Button>

      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        // A click on the dimmed backdrop lands on the <dialog> itself.
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="confirm-dialog m-auto w-[min(94vw,34rem)] overflow-visible bg-transparent p-0 text-ink"
      >
        <div className="pop relative rounded-3xl border border-gold/40 bg-paper p-5 shadow-[var(--shadow-lift)] sm:p-7">
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="absolute top-3 right-3 inline-flex size-11 cursor-pointer items-center justify-center rounded-xl text-muted transition hover:bg-cream hover:text-ink"
          >
            <X className="size-5" aria-hidden />
            <span className="sr-only">Close</span>
          </button>

          <div className="flex items-start gap-4 pr-10">
            <span aria-hidden className="inline-flex size-12 shrink-0 items-center justify-center rounded-2xl bg-santa text-cream shadow-[var(--shadow-soft)]">
              <HatGlasses className="size-6" />
            </span>
            <div>
              <h2 id={titleId} className="font-script text-4xl leading-none text-pine">
                Drop a Hint
              </h2>
              <p className="mt-1.5 text-sm text-muted">
                Your name is never shown or stored with a hint. Only hints for your own Child get through.
              </p>
            </div>
          </div>

          {posting.open ? (
            <HintForm key={round} action={action} pending={pending} values={state.values} error={state.error} />
          ) : (
            <div className="mt-6 flex items-start gap-3 rounded-2xl bg-cream px-4 py-4">
              <Lock className="mt-0.5 size-5 shrink-0 text-gold-ink" aria-hidden />
              <div>
                <p className="font-bold">{CLOSED[posting.reason].title}</p>
                <p className="text-sm text-muted">{CLOSED[posting.reason].body}</p>
              </div>
            </div>
          )}

          {mine.length > 0 && <MyHints mine={mine} />}
        </div>
      </dialog>

      {toast &&
        createPortal(
          <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex justify-center px-4">
            <p role="status" className="hint-toast pointer-events-auto flex items-center gap-3 rounded-2xl bg-pine px-5 py-3.5 font-bold text-cream shadow-[var(--shadow-lift)] ring-1 ring-gold/40">
              <Sparkles className="size-5 text-gold" aria-hidden />
              {toast}
              <button type="button" onClick={() => setToast(null)} className="-mr-2 inline-flex size-9 cursor-pointer items-center justify-center rounded-lg text-cream/70 hover:bg-white/10 hover:text-cream">
                <X className="size-4" aria-hidden />
                <span className="sr-only">Dismiss</span>
              </button>
            </p>
          </div>,
          document.body,
        )}
    </>
  );
}

function HintForm({ action, pending, values, error }: { action: (form: FormData) => void; pending: boolean; values?: Record<string, string>; error?: string }) {
  const { list } = useMembers();
  const [recipient, setRecipient] = useState(values?.recipient ?? "");
  const [text, setText] = useState(values?.body ?? "");
  const left = HINT_MAX - text.length;
  const options = list.filter((m) => !m.isMe).map((m) => ({ value: m.username, label: m.displayName, hint: `@${m.username}` }));

  return (
    <form action={action} className="mt-6 space-y-4">
      <label className="block">
        <span className="mb-1.5 block text-sm font-semibold">Who is it for?</span>
        <Select name="recipient" options={options} defaultValue={recipient} placeholder="Select a team member…" onChange={setRecipient} />
      </label>
      <div>
        <span className="mb-1.5 flex items-baseline justify-between text-sm font-semibold">
          Your hint
          <span aria-live="polite" className={`text-xs ${left < 25 ? "font-bold text-santa" : "font-medium text-muted"}`}>
            {text.length}/{HINT_MAX}
          </span>
        </span>
        <MentionTextarea
          name="body"
          label="Your hint"
          value={text}
          onChange={setText}
          maxLength={HINT_MAX}
          rows={4}
          placeholder="Give them a clue about yourself without revealing your identity..."
        />
        <span className="mt-1 block text-xs text-muted">Tip: type @ to mention a teammate (“I sit next to @…”). Describe yourself, never sign it.</span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={pending || !recipient || !text.trim()}>
          {pending ? "Dropping…" : "Drop Hint 🎅"}
        </Button>
        <FormMessage error={error} />
      </div>
    </form>
  );
}

/** The caller's own hints, folded away: only they can see this list, but someone might glance at their screen. */
function MyHints({ mine }: { mine: MyHint[] }) {
  return (
    <details className="group mt-6 rounded-2xl border border-gold/35 bg-cream/60">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 rounded-2xl px-4 font-bold transition hover:bg-cream [&::-webkit-details-marker]:hidden">
        Hints you&apos;ve dropped ({mine.length})
        <ChevronDown className="size-4 text-muted transition duration-200 group-open:rotate-180" aria-hidden />
      </summary>
      <div className="px-4 pb-4">
        <p className="text-xs text-muted">Only you can see this list.</p>
        <ul className="mt-3 max-h-72 space-y-2 overflow-auto">
          {mine.map((h) => (
            <li key={h.id} className="rounded-xl bg-white px-3 py-2.5 shadow-[var(--shadow-soft)]">
              <p className="text-xs font-bold text-pine">For {h.recipientName}</p>
              <p className="mt-0.5 text-sm break-words whitespace-pre-wrap">
                <MentionText text={h.body} />
              </p>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                <span suppressHydrationWarning>{formatHourWindowIST(h.postedHour)}</span>
                {h.hidden && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-santa px-2 py-0.5 font-bold text-white">
                    <EyeOff className="size-3" aria-hidden /> Hidden by an admin
                  </span>
                )}
                <DeleteHint hintId={h.id} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

function DeleteHint({ hintId }: { hintId: string }) {
  const [state, action, pending] = useActionState(deleteHintAction, {});
  return (
    <ConfirmForm
      action={action}
      confirm={{ title: "Delete this hint?", message: "It disappears from the board, with its comments.", confirmLabel: "Delete hint", icon: Trash2 }}
      className="ml-auto inline"
    >
      <input type="hidden" name="hintId" value={hintId} />
      <button type="submit" disabled={pending} className="inline-flex min-h-8 cursor-pointer items-center gap-1 font-bold text-muted transition hover:text-santa">
        <Trash2 className="size-3.5" aria-hidden /> Delete
      </button>
      {state.error && <span className="ml-2 text-santa">{state.error}</span>}
    </ConfirmForm>
  );
}
