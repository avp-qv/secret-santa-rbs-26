"use client";

import { useActionState, useState } from "react";
import { Heart } from "lucide-react";
import { Button, FormMessage, inputClass } from "@/components/ui";
import { postThanksAction } from "./actions";

const MAX = 500;

export function ThanksForm() {
  const [text, setText] = useState("");
  const [state, action, pending] = useActionState(async (prev: Parameters<typeof postThanksAction>[0], form: FormData) => {
    const result = await postThanksAction(prev, form);
    if (result.success) setText("");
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
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending || text.trim() === ""}>
          <Heart className="size-4" aria-hidden />
          {pending ? "Posting…" : "Post my thank-you"}
        </Button>
        <span className="text-xs text-muted">{text.length}/{MAX}. Notes show your name and are visible to everyone.</span>
        <FormMessage error={state.error} success={state.success} />
      </div>
    </form>
  );
}
