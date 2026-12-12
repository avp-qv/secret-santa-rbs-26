"use client";

import { useActionState, useState } from "react";
import { Send, Star } from "lucide-react";
import { Button, FormMessage, inputClass } from "@/components/ui";
import { sendFeedbackAction } from "./actions";

const MAX = 2000;
const LABELS = ["Not for me", "Meh", "It was fun", "Loved it", "Best Secret Santa ever"];

export function FeedbackForm() {
  const [state, action, pending] = useActionState(sendFeedbackAction, {});
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const shown = hover || rating;

  return (
    <form
      // Remount after a successful send so the form starts fresh.
      key={state.success ?? "form"}
      action={action}
      className="space-y-4"
    >
      <fieldset>
        <legend className="mb-1 text-sm font-bold">How much did you like it?</legend>
        <div className="flex flex-wrap items-center gap-1" onMouseLeave={() => setHover(0)}>
          {LABELS.map((label, i) => {
            const n = i + 1;
            return (
              <label key={n} className="cursor-pointer" onMouseEnter={() => setHover(n)}>
                <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => setRating(n)} className="peer sr-only" />
                <span className="sr-only">{`${n} of 5: ${label}`}</span>
                <Star
                  aria-hidden
                  className={`size-9 transition duration-150 peer-focus-visible:ring-4 peer-focus-visible:ring-gold/40 ${n <= shown ? "scale-110 fill-gold text-gold" : "text-muted/40"}`}
                />
              </label>
            );
          })}
          <span aria-live="polite" className="ml-2 text-sm font-semibold text-gold-ink">
            {shown ? LABELS[shown - 1] : "Tap a star"}
          </span>
        </div>
      </fieldset>

      <label className="block">
        <span className="mb-1 block text-sm font-bold">Suggestions, ideas for next time, or anything you want to tell the admins</span>
        <textarea
          name="body"
          defaultValue={state.values?.body}
          maxLength={MAX}
          rows={5}
          placeholder="What did you love? What should we change next year?"
          className={`${inputClass} resize-y`}
        />
      </label>

      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" name="anonymous" className="size-4 accent-pine" />
        Send anonymously (the admins won&apos;t see my name)
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          <Send className="size-4" aria-hidden />
          {pending ? "Sending…" : "Send feedback"}
        </Button>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
