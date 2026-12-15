"use client";

import { useActionState, useRef, useState } from "react";
import { Heart, ImagePlus, LoaderCircle, X } from "lucide-react";
import { Button, FormMessage, inputClass } from "@/components/ui";
import { ShrinkError, shrinkImage } from "@/lib/shrink-image";
import { IMAGE_EXT, MAX_THANKS_IMAGES, type ImageType } from "@/lib/wish-image";
import { postThanksAction } from "./actions";

const MAX = 500;

type Pic = { blob: Blob; type: ImageType; url: string };

export function ThanksForm() {
  const [text, setText] = useState("");
  // The optional gift pictures, shrunk in the browser. The file input has no name:
  // the action adds the shrunk files itself.
  const [pics, setPics] = useState<Pic[]>([]);
  const [working, setWorking] = useState(0);
  const [picError, setPicError] = useState<string>();
  const inputRef = useRef<HTMLInputElement>(null);
  const picsRef = useRef<Pic[]>([]);
  const choose = (next: Pic[]) => {
    picsRef.current = next;
    setPics(next);
  };
  const room = MAX_THANKS_IMAGES - pics.length - working;

  const removePic = (url: string) => {
    URL.revokeObjectURL(url);
    setPicError(undefined);
    choose(picsRef.current.filter((p) => p.url !== url));
  };
  const clearPics = () => {
    for (const p of picsRef.current) URL.revokeObjectURL(p.url);
    choose([]);
    setPicError(undefined);
  };

  async function take(files: File[]) {
    if (inputRef.current) inputRef.current.value = "";
    if (files.length === 0) return;
    setPicError(undefined);
    const chosen = files.slice(0, Math.max(0, room));
    if (files.length > chosen.length) setPicError(`A note can have up to ${MAX_THANKS_IMAGES} pictures, so only the first ${chosen.length || "none"} were added.`);
    for (const file of chosen) {
      setWorking((w) => w + 1);
      try {
        const { blob, type } = await shrinkImage(file);
        choose([...picsRef.current, { blob, type, url: URL.createObjectURL(blob) }]);
      } catch (err) {
        setPicError(err instanceof ShrinkError ? err.message : "Something went wrong with that picture. Please try another.");
      } finally {
        setWorking((w) => w - 1);
      }
    }
  }

  const [state, action, pending] = useActionState(async (prev: Parameters<typeof postThanksAction>[0], form: FormData) => {
    for (const p of picsRef.current) form.append("image", new File([p.blob], `thanks.${IMAGE_EXT[p.type]}`, { type: p.type }));
    const result = await postThanksAction(prev, form);
    if (result.success) {
      setText("");
      clearPics();
    }
    return result;
  }, {});

  return (
    <form action={action} className="space-y-3">
      <label className="block">
        <span className="font-script text-2xl text-santa">Dear Santa,</span>
        <textarea
          name="body"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={MAX}
          rows={3}
          required
          placeholder="Thank you for... (don't name your Santa, keep the mystery)"
          className={`${inputClass} mt-1 resize-y`}
        />
      </label>
      <div className="space-y-1.5">
        <span className="block text-sm font-semibold">
          Pictures of your gift <span className="font-normal text-muted">(optional, up to {MAX_THANKS_IMAGES}, so your Santa can see you liked it)</span>
        </span>
        <input ref={inputRef} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void take([...(e.target.files ?? [])])} />
        <ul className="flex flex-wrap items-center gap-3 pt-1" aria-label="Chosen pictures">
          {pics.map((p, i) => (
            <li key={p.url} className="pop relative size-24 sm:size-28">
              {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
              <img src={p.url} alt={`Gift picture ${i + 1}`} className="size-full rounded-xl border-4 border-white object-cover shadow-[var(--shadow-soft)] ring-1 ring-gold/40" />
              <button type="button" onClick={() => removePic(p.url)} aria-label={`Remove picture ${i + 1}`} title="Remove" className="absolute -top-3.5 -right-3.5 inline-flex size-11 cursor-pointer items-center justify-center">
                <span className="inline-flex size-7 items-center justify-center rounded-full bg-paper text-muted shadow-md ring-1 ring-gold/40 transition hover:bg-santa hover:text-white">
                  <X className="size-4" aria-hidden />
                </span>
              </button>
            </li>
          ))}
          {Array.from({ length: working }, (_, i) => (
            <li key={`working-${i}`} className="pop inline-flex size-24 items-center justify-center rounded-xl border-2 border-dashed border-gold/50 bg-cream/60 sm:size-28">
              <LoaderCircle className="size-6 animate-spin text-pine" aria-hidden />
              <span className="sr-only">Shrinking a picture…</span>
            </li>
          ))}
          {room > 0 && (
            <li className={pics.length + working === 0 ? "w-full" : ""}>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gold/50 bg-cream/50 text-sm font-bold text-muted transition hover:border-pine/40 hover:bg-pine/5 hover:text-pine ${
                  pics.length + working === 0 ? "min-h-14 w-full px-4" : "size-24 flex-col px-1 text-xs sm:size-28"
                }`}
              >
                <ImagePlus className="size-5" aria-hidden />
                {pics.length + working === 0 ? "Add pictures" : `Add (${room} left)`}
              </button>
            </li>
          )}
        </ul>
        {picError && (
          <p role="alert" className="text-sm font-semibold text-santa">
            {picError}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="w-full sm:w-auto" disabled={pending || working > 0 || text.trim() === ""}>
          <Heart className="size-4" aria-hidden />
          {pending ? "Posting…" : "Post my thank-you"}
        </Button>
        <span className="basis-full text-xs text-muted sm:basis-auto">{text.length}/{MAX}. Notes show your name and are visible to everyone.</span>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
