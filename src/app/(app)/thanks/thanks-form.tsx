"use client";

import { useActionState, useRef, useState } from "react";
import { Heart, ImagePlus, LoaderCircle, X } from "lucide-react";
import { Button, FormMessage, inputClass } from "@/components/ui";
import { ShrinkError, shrinkImage } from "@/lib/shrink-image";
import { IMAGE_EXT, type ImageType } from "@/lib/wish-image";
import { postThanksAction } from "./actions";

const MAX = 500;

export function ThanksForm() {
  const [text, setText] = useState("");
  // The optional gift picture, shrunk in the browser. The file input has no name:
  // the action adds the shrunk file itself.
  const [pic, setPic] = useState<{ blob: Blob; type: ImageType; url: string }>();
  const [working, setWorking] = useState(false);
  const [picError, setPicError] = useState<string>();
  const inputRef = useRef<HTMLInputElement>(null);
  const picRef = useRef(pic);
  const choose = (next?: typeof pic) => {
    picRef.current = next;
    setPic(next);
  };

  const clearPic = () => {
    if (pic) URL.revokeObjectURL(pic.url);
    choose(undefined);
    setPicError(undefined);
    if (inputRef.current) inputRef.current.value = "";
  };

  async function take(file: File | undefined) {
    if (!file) return;
    setPicError(undefined);
    setWorking(true);
    try {
      const { blob, type } = await shrinkImage(file);
      if (pic) URL.revokeObjectURL(pic.url);
      choose({ blob, type, url: URL.createObjectURL(blob) });
    } catch (err) {
      setPicError(err instanceof ShrinkError ? err.message : "Something went wrong with that picture. Please try another.");
    } finally {
      setWorking(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  const [state, action, pending] = useActionState(async (prev: Parameters<typeof postThanksAction>[0], form: FormData) => {
    const current = picRef.current;
    if (current) form.append("image", new File([current.blob], `thanks.${IMAGE_EXT[current.type]}`, { type: current.type }));
    const result = await postThanksAction(prev, form);
    if (result.success) {
      setText("");
      clearPic();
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
          Picture of your gift <span className="font-normal text-muted">(optional, so your Santa can see you liked it)</span>
        </span>
        <input ref={inputRef} type="file" accept="image/*" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => void take(e.target.files?.[0])} />
        {pic ? (
          <div className="pop relative size-24 sm:size-28">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local preview */}
            <img src={pic.url} alt="Your gift" className="size-full rounded-xl border-4 border-white object-cover shadow-[var(--shadow-soft)] ring-1 ring-gold/40" />
            <button type="button" onClick={clearPic} aria-label="Remove picture" title="Remove" className="absolute -top-3.5 -right-3.5 inline-flex size-11 cursor-pointer items-center justify-center">
              <span className="inline-flex size-7 items-center justify-center rounded-full bg-paper text-muted shadow-md ring-1 ring-gold/40 transition hover:bg-santa hover:text-white">
                <X className="size-4" aria-hidden />
              </span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={working}
            onClick={() => inputRef.current?.click()}
            className="flex min-h-14 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-gold/50 bg-cream/50 px-4 text-sm font-bold text-muted transition hover:border-pine/40 hover:bg-pine/5 hover:text-pine disabled:cursor-wait"
          >
            {working ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <ImagePlus className="size-5" aria-hidden />}
            {working ? "Shrinking your picture…" : "Add a picture"}
          </button>
        )}
        {picError && (
          <p role="alert" className="text-sm font-semibold text-santa">
            {picError}
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" className="w-full sm:w-auto" disabled={pending || working || text.trim() === ""}>
          <Heart className="size-4" aria-hidden />
          {pending ? "Posting…" : "Post my thank-you"}
        </Button>
        <span className="basis-full text-xs text-muted sm:basis-auto">{text.length}/{MAX}. Notes show your name and are visible to everyone.</span>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
