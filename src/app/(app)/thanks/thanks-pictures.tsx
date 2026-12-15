"use client";

import { ImagePlus, LoaderCircle, X } from "lucide-react";
import { useRef, useState } from "react";
import { ShrinkError, shrinkImage } from "@/lib/shrink-image";
import { IMAGE_EXT, MAX_THANKS_IMAGES, type ImageType } from "@/lib/wish-image";

type Pic = { blob: Blob; type: ImageType; url: string };

/**
 * The pictures on a note while writing or editing: saved ones that stay (by
 * address) and new ones, shrunk in the browser. The file input has no name:
 * `appendTo` adds the shrunk files to the submitted form itself.
 */
export function useThanksPictures(saved: string[] = []) {
  const [kept, setKept] = useState(saved);
  const [added, setAdded] = useState<Pic[]>([]);
  const [working, setWorking] = useState(0);
  const [error, setError] = useState<string>();
  const addedRef = useRef<Pic[]>([]);
  const room = MAX_THANKS_IMAGES - kept.length - added.length - working;

  const setNew = (next: Pic[]) => {
    addedRef.current = next;
    setAdded(next);
  };

  async function take(files: File[]) {
    if (files.length === 0) return;
    setError(undefined);
    const chosen = files.slice(0, Math.max(0, room));
    if (files.length > chosen.length) setError(`A note can have up to ${MAX_THANKS_IMAGES} pictures, so only the first ${chosen.length || "none"} were added.`);
    for (const file of chosen) {
      setWorking((w) => w + 1);
      try {
        const { blob, type } = await shrinkImage(file);
        setNew([...addedRef.current, { blob, type, url: URL.createObjectURL(blob) }]);
      } catch (err) {
        setError(err instanceof ShrinkError ? err.message : "Something went wrong with that picture. Please try another.");
      } finally {
        setWorking((w) => w - 1);
      }
    }
  }

  return {
    kept,
    added,
    working,
    room,
    error,
    take,
    removeKept: (src: string) => {
      setError(undefined);
      setKept((k) => k.filter((s) => s !== src));
    },
    removeAdded: (url: string) => {
      URL.revokeObjectURL(url);
      setError(undefined);
      setNew(addedRef.current.filter((p) => p.url !== url));
    },
    /** Back to the saved pictures, freeing any new previews. */
    reset: (next: string[] = []) => {
      for (const p of addedRef.current) URL.revokeObjectURL(p.url);
      setNew([]);
      setKept(next);
      setError(undefined);
    },
    appendTo: (form: FormData) => {
      for (const src of kept) form.append("keepImage", src.replace("/thanks-image/", ""));
      for (const p of addedRef.current) form.append("image", new File([p.blob], `thanks.${IMAGE_EXT[p.type]}`, { type: p.type }));
    },
  };
}

export type ThanksPictures = ReturnType<typeof useThanksPictures>;

function Tile({ src, label, onRemove }: { src: string; label: string; onRemove: () => void }) {
  return (
    <li className="pop relative size-24 sm:size-28">
      {/* eslint-disable-next-line @next/next/no-img-element -- a local preview or our own small, private image */}
      <img src={src} alt={label} className="size-full rounded-xl border-4 border-white object-cover shadow-[var(--shadow-soft)] ring-1 ring-gold/40" />
      <button type="button" onClick={onRemove} aria-label={`Remove ${label.toLowerCase()}`} title="Remove" className="absolute -top-3.5 -right-3.5 inline-flex size-11 cursor-pointer items-center justify-center">
        <span className="inline-flex size-7 items-center justify-center rounded-full bg-paper text-muted shadow-md ring-1 ring-gold/40 transition hover:bg-santa hover:text-white">
          <X className="size-4" aria-hidden />
        </span>
      </button>
    </li>
  );
}

export function PicturesField({ p }: { p: ThanksPictures }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const count = p.kept.length + p.added.length + p.working;
  return (
    <div className="space-y-1.5">
      <span className="block text-sm font-semibold">
        Pictures of your gift <span className="font-normal text-muted">(optional, up to {MAX_THANKS_IMAGES}, so your Santa can see you liked it)</span>
      </span>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          // Lets the same file be picked again after removing it.
          e.target.value = "";
          void p.take(files);
        }}
      />
      <ul className="flex flex-wrap items-center gap-3 pt-1" aria-label="Chosen pictures">
        {p.kept.map((src, i) => (
          <Tile key={src} src={src} label={`Gift picture ${i + 1}`} onRemove={() => p.removeKept(src)} />
        ))}
        {p.added.map((pic, i) => (
          <Tile key={pic.url} src={pic.url} label={`Gift picture ${p.kept.length + i + 1}`} onRemove={() => p.removeAdded(pic.url)} />
        ))}
        {Array.from({ length: p.working }, (_, i) => (
          <li key={`working-${i}`} className="pop inline-flex size-24 items-center justify-center rounded-xl border-2 border-dashed border-gold/50 bg-cream/60 sm:size-28">
            <LoaderCircle className="size-6 animate-spin text-pine" aria-hidden />
            <span className="sr-only">Shrinking a picture…</span>
          </li>
        ))}
        {p.room > 0 && (
          <li className={count === 0 ? "w-full" : ""}>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gold/50 bg-cream/50 text-sm font-bold text-muted transition hover:border-pine/40 hover:bg-pine/5 hover:text-pine ${
                count === 0 ? "min-h-14 w-full px-4" : "size-24 flex-col px-1 text-xs sm:size-28"
              }`}
            >
              <ImagePlus className="size-5" aria-hidden />
              {count === 0 ? "Add pictures" : `Add (${p.room} left)`}
            </button>
          </li>
        )}
      </ul>
      {p.error && (
        <p role="alert" className="text-sm font-semibold text-santa">
          {p.error}
        </p>
      )}
    </div>
  );
}
