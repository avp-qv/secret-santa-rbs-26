"use client";

import { CircleHelp, TriangleAlert, type LucideIcon } from "lucide-react";
import { useId, useRef, useState, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { Button, inputClass } from "./ui";

export type ConfirmOptions = {
  title: string;
  message?: ReactNode;
  /** Label of the button that goes ahead. */
  confirmLabel?: string;
  /** "danger" (red, for deleting or anything hard to undo) or "default" (evergreen). */
  tone?: "danger" | "default";
  icon?: LucideIcon;
  /** Make the user type `value` first; what they typed is sent as form field `field`. */
  typeToConfirm?: { value: string; field: string; label: string };
  /** An optional free-text box (e.g. a reason), sent as form field `field`. */
  textInput?: { field: string; label: string; placeholder?: string; maxLength?: number };
};

type Props = Omit<ComponentProps<"form">, "onSubmit"> & {
  /** What to ask, or a function of the clicked button (null = no question). */
  confirm: ConfirmOptions | null | ((submitter: HTMLButtonElement | null) => ConfirmOptions | null);
};

/**
 * A form that asks first, in a themed dialog instead of the browser's
 * confirm(). Submitting opens the dialog; "yes" re-submits the form with the
 * same button, so name/value pairs on the button still reach the action.
 */
export function ConfirmForm({ confirm, children, ...form }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const submitterRef = useRef<HTMLButtonElement | null>(null);
  const approved = useRef(false);
  const [ask, setAsk] = useState<ConfirmOptions | null>(null);
  const [typed, setTyped] = useState("");
  // Counts openings, to reset the optional text box each time.
  const [open, setOpen] = useState(0);
  const titleId = useId();
  const messageId = useId();

  const canConfirm = !ask?.typeToConfirm || typed.trim() === ask.typeToConfirm.value;

  const close = () => dialogRef.current?.close();
  const approve = () => {
    if (!canConfirm) return;
    close();
    approved.current = true;
    formRef.current?.requestSubmit(submitterRef.current ?? undefined);
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    if (approved.current) {
      approved.current = false;
      return;
    }
    // Enter inside the dialog's own text box.
    if (dialogRef.current?.open) {
      e.preventDefault();
      return approve();
    }

    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const options = typeof confirm === "function" ? confirm(submitter) : confirm;
    if (!options) return;
    e.preventDefault();
    submitterRef.current = submitter;
    setAsk(options);
    setTyped("");
    setOpen((n) => n + 1);
    dialogRef.current?.showModal();
  };

  const danger = (ask?.tone ?? "danger") === "danger";
  const Icon = ask?.icon ?? (danger ? TriangleAlert : CircleHelp);

  return (
    <form ref={formRef} onSubmit={onSubmit} {...form}>
      {children}
      <dialog
        ref={dialogRef}
        aria-labelledby={titleId}
        aria-describedby={ask?.message ? messageId : undefined}
        // A click on the dimmed backdrop lands on the <dialog> itself.
        onClick={(e) => e.target === e.currentTarget && close()}
        // It sits inside the form in the DOM, so reset text styles it would inherit.
        className="confirm-dialog m-auto w-[min(92vw,28rem)] overflow-visible bg-transparent p-0 text-left text-base leading-normal font-normal tracking-normal whitespace-normal text-ink normal-case"
      >
        {ask && (
          <div className="pop rounded-3xl border border-gold/40 bg-paper p-6 shadow-[var(--shadow-lift)]">
            <div className="flex items-start gap-4">
              <span
                aria-hidden
                className={`inline-flex size-12 shrink-0 items-center justify-center rounded-2xl ${
                  danger ? "bg-santa/10 text-santa ring-1 ring-santa/20" : "bg-pine/10 text-pine ring-1 ring-pine/20"
                }`}
              >
                <Icon className="size-6" />
              </span>
              <div className="min-w-0 pt-1">
                <h2 id={titleId} className="font-script text-3xl leading-tight text-pine">
                  {ask.title}
                </h2>
                {ask.message && (
                  <div id={messageId} className="mt-1.5 text-muted">
                    {ask.message}
                  </div>
                )}
              </div>
            </div>

            {ask.typeToConfirm && (
              <label className="mt-5 block">
                <span className="mb-1.5 block text-sm font-semibold">{ask.typeToConfirm.label}</span>
                <input
                  name={ask.typeToConfirm.field}
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  autoComplete="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  autoFocus
                  placeholder={ask.typeToConfirm.value}
                  className={`${inputClass} min-h-11 font-mono`}
                />
              </label>
            )}

            {ask.textInput && (
              <label className="mt-5 block">
                <span className="mb-1.5 block text-sm font-semibold">
                  {ask.textInput.label} <span className="font-normal text-muted">(optional)</span>
                </span>
                <input
                  // Keyed so each opening starts empty.
                  key={`${ask.title}-${open}`}
                  name={ask.textInput.field}
                  maxLength={ask.textInput.maxLength}
                  placeholder={ask.textInput.placeholder}
                  autoComplete="off"
                  autoFocus
                  className={`${inputClass} min-h-11`}
                />
              </label>
            )}

            <div className="mt-6 flex flex-wrap justify-end gap-2">
              {/* Cancel takes the focus, so a stray Enter never confirms. */}
              <Button type="button" variant="quiet" onClick={close} autoFocus={!ask.typeToConfirm && !ask.textInput}>
                Cancel
              </Button>
              <Button type="button" variant={danger ? "primary" : "secondary"} onClick={approve} disabled={!canConfirm}>
                {ask.confirmLabel ?? "Yes, go ahead"}
              </Button>
            </div>
          </div>
        )}
      </dialog>
    </form>
  );
}
