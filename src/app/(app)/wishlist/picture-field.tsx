"use client";

import { ImagePlus, LoaderCircle, Undo2, X } from "lucide-react";
import { useId, useRef, useState, type DragEvent } from "react";
import { ShrinkError, shrinkImage } from "@/lib/shrink-image";
import { IMAGE_EXT, MAX_IMAGES, type ImageType } from "@/lib/wish-image";

export type NewPicture = { blob: Blob; type: ImageType; url: string };

/**
 * The wish's pictures while editing: which saved ones stay (by address) and
 * which new ones were added. The form's own file input has no name: the action
 * wrapper adds the shrunk files itself, so React's reset of the form after a
 * failed save can't drop them.
 */
export type Pictures = { kept: string[]; added: NewPicture[]; working: number };

export const pictures = (saved: string[] = []): Pictures => ({ kept: saved, added: [], working: 0 });

/** Adds the new pictures, and the saved ones to remove, to the submitted form. */
export function addPictures(form: FormData, p: Pictures, saved: string[]) {
  for (const pic of p.added) form.append("image", new File([pic.blob], `wish.${IMAGE_EXT[pic.type]}`, { type: pic.type }));
  for (const path of saved) if (!p.kept.includes(path)) form.append("removeImage", path.replace("/wish-image/", ""));
}

const kb = (bytes: number) => `${Math.max(1, Math.round(bytes / 1024))} KB`;

const tile = "relative size-20 shrink-0 rounded-xl sm:size-24";

function Tile({ src, label, note, onRemove }: { src: string; label: string; note?: string; onRemove: () => void }) {
  return (
    <li className={`${tile} pop`}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a local preview or our own small, private image */}
      <img src={src} alt={label} className="size-full rounded-xl border-4 border-white object-cover shadow-[var(--shadow-soft)] ring-1 ring-gold/40" />
      {note && (
        <span className="absolute inset-x-1 bottom-1 rounded-md bg-pine/80 py-0.5 text-center text-[0.65rem] font-bold text-cream">{note}</span>
      )}
      {/* A 44px target around a small round button on the corner. */}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${label.toLowerCase()}`}
        title="Remove"
        className="group/rm absolute -top-3.5 -right-3.5 inline-flex size-11 cursor-pointer items-center justify-center"
      >
        <span className="inline-flex size-7 items-center justify-center rounded-full bg-paper text-muted shadow-md ring-1 ring-gold/40 transition duration-200 ease-out-soft group-hover/rm:scale-110 group-hover/rm:bg-santa group-hover/rm:text-white group-active/rm:scale-90">
          <X className="size-4" aria-hidden />
        </span>
      </button>
    </li>
  );
}

export function PictureField({
  saved,
  value,
  onChange,
}: {
  /** The saved pictures' addresses, when editing a wish that has some. */
  saved: string[];
  value: Pictures;
  onChange: (update: (p: Pictures) => Pictures) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const hintId = useId();

  const count = value.kept.length + value.added.length;
  const room = MAX_IMAGES - count - value.working;
  const removedSaved = saved.filter((s) => !value.kept.includes(s)).length;

  async function take(files: File[]) {
    if (files.length === 0) return;
    setError(undefined);
    const chosen = files.slice(0, Math.max(0, room));
    if (files.length > chosen.length) setError(`A wish can have up to ${MAX_IMAGES} pictures, so only the first ${chosen.length || "none"} were added.`);
    // Shrink them one by one, showing each as soon as it's ready.
    for (const file of chosen) {
      onChange((p) => ({ ...p, working: p.working + 1 }));
      try {
        const { blob, type } = await shrinkImage(file);
        const pic = { blob, type, url: URL.createObjectURL(blob) };
        onChange((p) => ({ ...p, added: [...p.added, pic], working: p.working - 1 }));
      } catch (err) {
        setError(err instanceof ShrinkError ? err.message : "Something went wrong with that picture. Please try another.");
        onChange((p) => ({ ...p, working: p.working - 1 }));
      }
    }
    // Lets the same file be picked again after removing it.
    if (inputRef.current) inputRef.current.value = "";
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    void take([...e.dataTransfer.files]);
  };

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1.5 text-sm font-semibold">
        Pictures of it <span className="font-normal text-muted">(optional, up to {MAX_IMAGES})</span>
      </legend>
      <p id={hintId} className="-mt-1 mb-2 text-xs text-muted">
        We shrink each one to a small file before it&apos;s sent, so any photo or screenshot works.
      </p>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => void take([...(e.target.files ?? [])])}
      />

      <ul className="flex flex-wrap items-center gap-3 pt-1" aria-label="Chosen pictures">
        {value.kept.map((src, i) => (
          <Tile
            key={src}
            src={src}
            label={`Picture ${i + 1}`}
            onRemove={() => {
              setError(undefined);
              onChange((p) => ({ ...p, kept: p.kept.filter((k) => k !== src) }));
            }}
          />
        ))}
        {value.added.map((pic, i) => (
          <Tile
            key={pic.url}
            src={pic.url}
            label={`Picture ${value.kept.length + i + 1}`}
            note={`New · ${kb(pic.blob.size)}`}
            onRemove={() => {
              setError(undefined);
              URL.revokeObjectURL(pic.url);
              onChange((p) => ({ ...p, added: p.added.filter((a) => a.url !== pic.url) }));
            }}
          />
        ))}
        {Array.from({ length: value.working }, (_, i) => (
          <li key={`working-${i}`} className={`${tile} pop inline-flex items-center justify-center border-2 border-dashed border-gold/50 bg-cream/60`}>
            <LoaderCircle className="size-6 animate-spin text-pine" aria-hidden />
            <span className="sr-only">Shrinking a picture…</span>
          </li>
        ))}
        {room > 0 && (
          <li className={count + value.working === 0 ? "w-full" : ""}>
            <button
              type="button"
              aria-describedby={hintId}
              onClick={() => inputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed text-sm font-bold transition duration-200 ease-out-soft focus-visible:ring-4 focus-visible:ring-gold/40 focus-visible:outline-none ${
                count + value.working === 0 ? "min-h-20 w-full px-4 py-3" : "size-20 flex-col px-1 text-xs sm:size-24"
              } ${dragging ? "scale-[1.02] border-pine bg-pine/10 text-pine" : "border-gold/50 bg-cream/50 text-muted hover:border-pine/40 hover:bg-pine/5 hover:text-pine"}`}
            >
              <ImagePlus className="size-5" aria-hidden />
              {count + value.working === 0 ? (
                <>
                  Add pictures <span className="font-normal">or drop them here</span>
                </>
              ) : (
                <>Add ({room} left)</>
              )}
            </button>
          </li>
        )}
      </ul>

      {removedSaved > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          {removedSaved === 1 ? "1 saved picture" : `${removedSaved} saved pictures`} will be removed when you save.
          <button
            type="button"
            className="-ml-1 inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-muted transition duration-200 ease-out-soft hover:bg-cream hover:text-ink active:scale-95"
            onClick={() => {
              // Bring them back in their saved order; new ones stay as long as there's room.
              const dropped = value.added.slice(Math.max(0, MAX_IMAGES - saved.length));
              for (const d of dropped) URL.revokeObjectURL(d.url);
              onChange((p) => ({ ...p, kept: saved, added: p.added.filter((a) => !dropped.includes(a)) }));
            }}
          >
            <Undo2 className="size-4" aria-hidden /> Keep {removedSaved === 1 ? "it" : "them"}
          </button>
        </p>
      )}
      {error && (
        <p role="alert" className="text-sm font-semibold text-santa">
          {error}
        </p>
      )}
    </fieldset>
  );
}
