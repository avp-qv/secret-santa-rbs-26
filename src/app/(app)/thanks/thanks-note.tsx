"use client";

import { Heart, Pencil, Trash2, ZoomIn } from "lucide-react";
import { useActionState, useState } from "react";
import { ConfirmForm } from "@/components/confirm-form";
import { Button, FormMessage, inputClass } from "@/components/ui";
import { deleteThanksAction, editThanksAction } from "./actions";
import { PicturesField, useThanksPictures } from "./thanks-pictures";
import { ThanksViewer } from "./thanks-viewer";

const MAX = 500;

export type NoteData = { id: string; body: string; images: string[]; authorName: string; when: string; mine: boolean };

export function ThanksNote({ note, canDelete }: { note: NoteData; canDelete: boolean }) {
  const [editing, setEditing] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);

  return (
    <>
      <p className="font-script text-2xl text-santa">Dear Santa,</p>
      {editing ? (
        <EditForm note={note} onDone={() => setEditing(false)} />
      ) : (
        <>
          <p className="mt-1 break-words whitespace-pre-wrap">{note.body}</p>
          {note.images.length > 0 && (
            <div className={`mt-3 grid gap-2.5 ${note.images.length > 1 ? "grid-cols-2" : ""}`}>
              {note.images.map((src, k) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => setViewing(k)}
                  aria-label={`Look closer at ${note.images.length > 1 ? `picture ${k + 1} of the gift` : "the gift"} ${note.authorName} got`}
                  className="tv-thumb group/thumb relative flex cursor-zoom-in justify-center overflow-hidden rounded-lg border-4 border-white bg-white/70 shadow-[var(--shadow-soft)] ring-1 ring-gold/40 transition duration-300 ease-spring hover:-translate-y-1 hover:rotate-[-1.5deg] hover:shadow-[var(--shadow-lift)] focus-visible:ring-4 focus-visible:ring-gold/60 focus-visible:outline-none active:scale-[0.98]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- our own small, private image */}
                  <img src={src} alt={`The gift ${note.authorName} got`} loading="lazy" className="block h-auto max-h-72 w-auto max-w-full rounded object-contain" />
                  <span className="absolute right-1.5 bottom-1.5 inline-flex size-8 items-center justify-center rounded-full bg-pine/85 text-cream opacity-90 shadow ring-2 ring-white/80 transition duration-200 group-hover/thumb:scale-110">
                    <ZoomIn className="size-4" aria-hidden />
                  </span>
                </button>
              ))}
            </div>
          )}
          <p className="mt-3 flex items-start gap-1.5 text-sm text-muted">
            <Heart className="mt-1.5 size-4 shrink-0 fill-santa text-santa" aria-hidden />
            <span className="min-w-0 font-script text-xl break-words text-pine">with love, {note.authorName}</span>
          </p>
        </>
      )}

      <div className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
        <span>{note.when}</span>
        <span className="flex items-center">
          {note.mine && !editing && (
            <button type="button" onClick={() => setEditing(true)} className="inline-flex min-h-11 cursor-pointer items-center gap-1 px-2 font-bold transition hover:text-pine">
              <Pencil className="size-3" aria-hidden /> Edit
            </button>
          )}
          {canDelete && !editing && (
            <ConfirmForm
              action={deleteThanksAction}
              confirm={{
                title: note.mine ? "Delete your thank-you note?" : "Delete this note?",
                message: "It's removed from the wall, with its pictures. This can't be undone.",
                confirmLabel: "Delete note",
                icon: Trash2,
              }}
            >
              <input type="hidden" name="noteId" value={note.id} />
              <button type="submit" className="-mr-2 min-h-11 cursor-pointer px-2 font-bold transition hover:text-santa">
                Delete
              </button>
            </ConfirmForm>
          )}
        </span>
      </div>

      {viewing !== null && <ThanksViewer images={note.images} start={viewing} author={note.authorName} text={note.body} onClose={() => setViewing(null)} />}
    </>
  );
}

function EditForm({ note, onDone }: { note: NoteData; onDone: () => void }) {
  const [text, setText] = useState(note.body);
  const pics = useThanksPictures(note.images);
  const [state, action, pending] = useActionState(async (prev: Parameters<typeof editThanksAction>[0], form: FormData) => {
    pics.appendTo(form);
    const result = await editThanksAction(prev, form);
    if (result.success) {
      pics.reset();
      onDone();
    }
    return result;
  }, {});

  return (
    <form action={action} className="mt-1 space-y-3">
      <input type="hidden" name="noteId" value={note.id} />
      <textarea name="body" value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX} rows={4} required aria-label="Your thank-you note" className={`${inputClass} resize-y`} />
      <PicturesField p={pics} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" className="min-h-11" disabled={pending || pics.working > 0 || text.trim() === ""}>
          {pending ? "Saving…" : "Save changes"}
        </Button>
        <button
          type="button"
          onClick={() => {
            pics.reset();
            onDone();
          }}
          className="inline-flex min-h-11 cursor-pointer items-center rounded-xl px-3 text-sm font-bold text-muted transition hover:bg-pine/8 hover:text-pine"
        >
          Cancel
        </button>
        <span className="basis-full text-xs text-muted">{text.length}/{MAX}</span>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
