"use client";

import { Clock, EyeOff, HatGlasses, MessageCircle, Reply, Search, Send, Trash2, Users, X } from "lucide-react";
import { useActionState, useState } from "react";
import { ConfirmForm, type ConfirmOptions } from "@/components/confirm-form";
import { Select } from "@/components/select";
import { Button, FormMessage } from "@/components/ui";
import { formatDateTimeIST, formatHourWindowIST } from "@/lib/format";
import { mentionedUsernames } from "@/lib/mentions";
import type { BoardHint, HintComment } from "@/lib/server/hints";
import {
  adminDeleteCommentAction,
  adminDeleteHintAction,
  commentAction,
  deleteCommentAction,
  setCommentHiddenAction,
  setHintHiddenAction,
} from "./actions";
import { Avatar, hashOf, MentionText, MentionTextarea, useMembers } from "./mentions-ui";

const COMMENT_MAX = 300;
const TILTS = ["-1.6deg", "-0.8deg", "0.4deg", "0.9deg", "1.5deg"];
const PINS = ["var(--color-santa)", "var(--color-pine-light)", "var(--color-gold)", "var(--color-berry)"];

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : word.endsWith("s") ? "es" : "s"}`;

/** Everyone's hints, newest first, with an in-page recipient filter (no per-person URLs). */
export function HintBoardView({ hints, isAdmin }: { hints: BoardHint[]; isAdmin: boolean }) {
  const { list } = useMembers();
  const [filter, setFilter] = useState("");
  // Hints that arrive while the page is open drop in with a glow.
  const [initial] = useState(() => new Set(hints.map((h) => h.id)));

  const counts = new Map<string, number>();
  for (const h of hints) counts.set(h.recipient, (counts.get(h.recipient) ?? 0) + 1);
  const shown = filter ? hints.filter((h) => h.recipient === filter) : hints;
  const guesses = hints.reduce((n, h) => n + h.comments.filter((c) => c.isGuess).length, 0);
  const options = [
    { value: "", label: "Everyone", hint: plural(hints.length, "hint") },
    ...list.map((m) => ({
      value: m.username,
      label: m.isMe ? `${m.displayName} (you)` : m.displayName,
      hint: counts.get(m.username) ? plural(counts.get(m.username)!, "hint") : "No hints yet",
    })),
  ];
  const filterName = list.find((m) => m.username === filter)?.displayName;

  return (
    <div className="relative space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <label className="block w-full max-w-xs">
          <span className="mb-1.5 flex items-center gap-1.5 text-sm font-bold text-cream">
            <Search className="size-4 text-gold" aria-hidden /> Show hints for
          </span>
          <Select name="filter" options={options} defaultValue="" onChange={setFilter} />
        </label>
        <p className="flex flex-wrap gap-2 text-sm font-bold text-cream/90" aria-live="polite">
          <span className="rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/15">{plural(hints.length, "clue")} on the board</span>
          <span className="rounded-full bg-white/10 px-3 py-1.5 ring-1 ring-white/15">{plural(guesses, "guess")} so far</span>
        </p>
      </div>

      {hints.length === 0 ? (
        <EmptyBoard title="No clues yet!" body="Looks like our Santas are still keeping their secrets. 👀🎅" />
      ) : shown.length === 0 ? (
        <EmptyBoard title={`No clues for ${filterName ?? "them"} yet`} body="Their Santa is playing it cool. Check back later! 👀" />
      ) : (
        <ol className="grid items-start gap-x-6 gap-y-8 md:grid-cols-2">
          {shown.map((h, i) => (
            <HintCard key={h.id} hint={h} index={i} fresh={!initial.has(h.id)} isAdmin={isAdmin} />
          ))}
        </ol>
      )}
    </div>
  );
}

function EmptyBoard({ title, body }: { title: string; body: string }) {
  return (
    <div className="pop mx-auto flex max-w-md flex-col items-center rounded-3xl bg-paper px-6 py-10 text-center shadow-[var(--shadow-lift)]">
      <span className="relative inline-flex size-20 items-center justify-center rounded-full bg-gold/15 text-gold-ink">
        <HatGlasses className="size-9" aria-hidden />
        <Search className="hint-search fx absolute -right-1 -bottom-1 size-8 rounded-full bg-paper p-1 text-santa" aria-hidden />
      </span>
      <p className="mt-4 font-script text-3xl text-pine">{title}</p>
      <p className="mt-1 text-muted">{body}</p>
    </div>
  );
}

/** The people guessed most for one hint (one vote per guesser and suspect). Never says who is right. */
function suspectsOf(hint: BoardHint, isKnown: (u: string) => boolean): { username: string; votes: number }[] {
  const seen = new Set<string>();
  const votes = new Map<string, number>();
  for (const c of hint.comments) {
    if (!c.isGuess || c.hidden) continue;
    for (const u of mentionedUsernames(c.body, isKnown)) {
      const key = `${c.authorUsername}\u0000${u}`;
      if (u === hint.recipient || seen.has(key)) continue;
      seen.add(key);
      votes.set(u, (votes.get(u) ?? 0) + 1);
    }
  }
  return [...votes].map(([username, n]) => ({ username, votes: n })).sort((a, b) => b.votes - a.votes || a.username.localeCompare(b.username)).slice(0, 3);
}

function HintCard({ hint, index, fresh, isAdmin }: { hint: BoardHint; index: number; fresh: boolean; isAdmin: boolean }) {
  const { byUsername } = useMembers();
  const [open, setOpen] = useState(false);
  const h = hashOf(hint.id);
  const suspects = suspectsOf(hint, (u) => byUsername.has(u));
  const visibleComments = hint.comments.length;
  const forMe = byUsername.get(hint.recipient)?.isMe ?? false;

  return (
    <li className={`relative z-0 focus-within:z-20 hover:z-10 ${fresh ? "" : "rise"}`} style={{ "--i": Math.min(index, 8) } as React.CSSProperties}>
      <article
        aria-label={`Hint for ${hint.recipientName}`}
        className={`hint-card relative rounded-3xl border border-gold/45 bg-paper px-5 pt-8 pb-4 shadow-[var(--shadow-soft)] sm:px-6 ${open ? "is-open" : ""} ${fresh ? "hint-drop" : ""} ${hint.hidden ? "opacity-60" : ""}`}
        style={{ "--tilt": TILTS[h % TILTS.length], "--pin": PINS[h % PINS.length] } as React.CSSProperties}
      >
        <span aria-hidden className="hint-pin absolute top-2.5 left-1/2 size-4 -translate-x-1/2 rounded-full" />
        {/* A big faint question mark, clipped to the card. */}
        <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
          <span className="absolute -right-2 -bottom-10 font-script text-[11rem] leading-none text-gold/12 select-none">?</span>
        </span>

        <div className="relative">
          <div className="flex items-center gap-3">
            <span aria-hidden className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-santa text-cream ring-4 ring-santa/10">
              <HatGlasses className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-bold leading-tight">Anonymous Santa</p>
              <p className="text-xs text-muted">dropped a clue</p>
            </div>
            {hint.hidden && (
              <span className="inline-flex items-center gap-1 rounded-full bg-santa px-2 py-0.5 text-xs font-bold text-white">
                <EyeOff className="size-3" aria-hidden /> Hidden
              </span>
            )}
          </div>

          <h2 className="mt-4 text-lg leading-snug font-bold text-pine">
            Hint for <span className={forMe ? "rounded-md bg-gold/25 box-decoration-clone px-1 text-gold-ink" : "text-santa"}>{hint.recipientName}</span>
            {forMe && <span className="ml-1.5 text-sm font-semibold text-muted">(that&apos;s you!)</span>}
          </h2>
          <blockquote className="mt-1.5 font-script text-[1.7rem] leading-tight break-words whitespace-pre-wrap text-ink">
            “<MentionText text={hint.body} />”
          </blockquote>

          {suspects.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-bold tracking-wide text-muted uppercase">Suspects</span>
              {suspects.map((s, i) => {
                const m = byUsername.get(s.username)!;
                return (
                  <span key={s.username} className={`pop inline-flex items-center gap-1.5 rounded-full py-0.5 pr-2.5 pl-0.5 text-xs font-bold ${i === 0 ? "bg-santa/10 text-santa" : "bg-pine/8 text-pine"}`}>
                    <Avatar username={m.username} name={m.displayName} className="size-6 text-[10px]" />
                    {m.displayName}
                    {s.votes > 1 && <span className="opacity-70">×{s.votes}</span>}
                  </span>
                );
              })}
            </div>
          )}

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-gold/50 pt-3 text-xs text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-3.5" aria-hidden />
              <span>
                Posted anonymously · <span suppressHydrationWarning>{formatHourWindowIST(hint.postedHour)}</span>
              </span>
            </span>
            <button
              type="button"
              aria-expanded={open}
              onClick={() => setOpen((o) => !o)}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-bold transition duration-200 ease-out-soft ${
                open ? "bg-pine text-cream" : "bg-pine/8 text-pine hover:bg-pine/15"
              }`}
            >
              <MessageCircle className="size-4" aria-hidden />
              {visibleComments === 0 ? "Comment or guess" : plural(visibleComments, "comment")}
            </button>
          </div>

          {isAdmin && (
            <div className="mt-3 flex items-center gap-4 rounded-xl bg-santa/5 px-3 py-2 text-xs">
              <span className="font-bold text-muted">Admin</span>
              <HideToggle field="hintId" id={hint.id} hidden={hint.hidden} action={setHintHiddenAction} what="hint" />
              <AdminDelete field="hintId" id={hint.id} action={adminDeleteHintAction} what="hint" />
            </div>
          )}

          {open && <Thread hint={hint} isAdmin={isAdmin} />}
        </div>
      </article>
    </li>
  );
}

function Thread({ hint, isAdmin }: { hint: BoardHint; isAdmin: boolean }) {
  return (
    <div className="pop mt-4 space-y-3">
      {hint.comments.length === 0 ? (
        <p className="flex items-center gap-2 rounded-2xl bg-cream px-4 py-3 text-sm text-muted">
          <Users className="size-4 shrink-0" aria-hidden /> No guesses yet. Who do you think it is?
        </p>
      ) : (
        <ol className="space-y-2.5">
          {hint.comments
            .filter((c) => !c.parentId)
            .map((c) => (
              <Comment key={c.id} c={c} hintId={hint.id} isAdmin={isAdmin} locked={hint.hidden} replies={hint.comments.filter((r) => r.parentId === c.id)} />
            ))}
        </ol>
      )}
      {!hint.hidden && <CommentForm hintId={hint.id} />}
    </div>
  );
}

function Comment({ c, hintId, threadId = c.id, isAdmin, locked, replies = [], isReply = false }: { c: HintComment; hintId: string; threadId?: string; isAdmin: boolean; locked: boolean; replies?: HintComment[]; isReply?: boolean }) {
  const [replying, setReplying] = useState(false);
  return (
    <li className={`rise flex gap-2.5 ${c.hidden ? "opacity-60" : ""}`}>
      <Avatar username={c.authorUsername} name={c.authorName} className={`mt-0.5 text-xs ${isReply ? "size-7" : "size-8"}`} />
      <div className="min-w-0 flex-1">
        <div className={`rounded-2xl rounded-tl-md px-3.5 py-2 ${c.isGuess ? "bg-gold/15 ring-1 ring-gold/40" : "bg-cream"}`}>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
            <span className="font-bold text-ink">
              {c.authorName}
              {c.mine && <span className="ml-1 font-semibold text-muted">(you)</span>}
            </span>
            {c.isGuess && (
              <span className="inline-flex items-center gap-1 rounded-full bg-gold px-2 py-px font-bold text-pine-deep">
                <Search className="size-3" aria-hidden /> Guess
              </span>
            )}
            <span className="text-muted">{formatDateTimeIST(c.createdAt)}</span>
            {c.hidden && <span className="font-bold text-santa">Hidden by an admin</span>}
          </div>
          <p className="mt-0.5 text-sm break-words whitespace-pre-wrap">
            <MentionText text={c.body} />
          </p>
          <div className="mt-1 flex gap-3 text-xs">
            {!locked && !c.hidden && (
              <button
                type="button"
                aria-expanded={replying}
                onClick={() => setReplying((r) => !r)}
                className="inline-flex cursor-pointer items-center gap-1 font-bold text-muted transition hover:text-pine"
              >
                <Reply className="size-3" aria-hidden /> Reply
              </button>
            )}
            {c.mine && <DeleteComment commentId={c.id} />}
            {isAdmin && <HideToggle field="commentId" id={c.id} hidden={c.hidden} action={setCommentHiddenAction} what="comment" />}
            {isAdmin && !c.mine && <AdminDelete field="commentId" id={c.id} action={adminDeleteCommentAction} what="comment" />}
          </div>
        </div>
        {(replies.length > 0 || replying) && (
          <div className="mt-2 space-y-2.5">
            {replies.length > 0 && (
              <ol className="space-y-2.5">
                {replies.map((r) => (
                  <Comment key={r.id} c={r} hintId={hintId} threadId={c.id} isAdmin={isAdmin} locked={locked} isReply />
                ))}
              </ol>
            )}
            {replying && <CommentForm hintId={hintId} parentId={threadId} initialText={`@${c.authorUsername} `} onCancel={() => setReplying(false)} />}
          </div>
        )}
      </div>
    </li>
  );
}

function CommentForm({ hintId, parentId, initialText, onCancel }: { hintId: string; parentId?: string; initialText?: string; onCancel?: () => void }) {
  const [state, action, pending] = useActionState(commentAction, {});
  // Every result remounts the composer: empty after a success, the typed text after an error.
  const [seen, setSeen] = useState(state);
  const [round, setRound] = useState(0);
  if (seen !== state) {
    setSeen(state);
    setRound((r) => r + 1);
  }
  return (
    <div>
      <Composer key={round} hintId={hintId} parentId={parentId} initialText={state.success ? "" : initialText} onCancel={onCancel} action={action} pending={pending} values={state.values} />
      <FormMessage error={state.error} success={state.success} />
    </div>
  );
}

function Composer({ hintId, parentId, initialText = "", onCancel, action, pending, values }: { hintId: string; parentId?: string; initialText?: string; onCancel?: () => void; action: (f: FormData) => void; pending: boolean; values?: Record<string, string> }) {
  const [text, setText] = useState(values?.body ?? initialText);
  const [guess, setGuess] = useState(values?.guess === "true");
  const startGuess = () => {
    setGuess(true);
    if (!text.includes("@")) setText((t) => (t.trim() ? `${t.trimEnd()} ` : "I think it's "));
  };

  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="hintId" value={hintId} />
      {parentId && <input type="hidden" name="parentId" value={parentId} />}
      <input type="hidden" name="guess" value={String(guess)} />
      <MentionTextarea
        name="body"
        label={guess ? "Your guess" : "Your comment"}
        value={text}
        onChange={setText}
        maxLength={COMMENT_MAX}
        rows={2}
        placeholder={guess ? "Who's their Santa? Type @ to name your suspect…" : "Chat, tease or guess… type @ to mention someone"}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          aria-pressed={guess}
          onClick={() => (guess ? setGuess(false) : startGuess())}
          className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-bold transition duration-200 ease-out-soft active:scale-[0.97] ${
            guess ? "bg-gold text-pine-deep shadow-[var(--shadow-soft)]" : "border border-gold/50 text-gold-ink hover:bg-gold/10"
          }`}
        >
          <Search className="size-4" aria-hidden /> {guess ? "It's a guess" : "Make a guess"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="ml-auto inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-muted transition hover:bg-pine/8 hover:text-pine">
            <X className="size-4" aria-hidden /> Cancel
          </button>
        )}
        <Button type="submit" size="sm" disabled={pending || !text.trim()} className={`${onCancel ? "" : "ml-auto "}min-h-10`}>
          <Send className="size-4" aria-hidden />
          {pending ? "Posting…" : guess ? "Post guess" : "Post"}
        </Button>
      </div>
    </form>
  );
}

function DeleteComment({ commentId }: { commentId: string }) {
  const [state, action, pending] = useActionState(deleteCommentAction, {});
  return (
    <ConfirmForm action={action} confirm={{ title: "Delete your comment?", confirmLabel: "Delete", icon: Trash2 }} className="inline">
      <input type="hidden" name="commentId" value={commentId} />
      <button type="submit" disabled={pending} className="inline-flex cursor-pointer items-center gap-1 font-bold text-muted transition hover:text-santa">
        <Trash2 className="size-3" aria-hidden /> Delete
      </button>
      {state.error && <span className="ml-2 text-santa">{state.error}</span>}
    </ConfirmForm>
  );
}

function HideToggle({
  field,
  id,
  hidden,
  action: serverAction,
  what,
}: {
  field: "hintId" | "commentId";
  id: string;
  hidden: boolean;
  action: typeof setHintHiddenAction;
  what: "hint" | "comment";
}) {
  const [state, action, pending] = useActionState(serverAction, {});
  const confirm: ConfirmOptions | null = hidden
    ? null
    : {
        title: `Hide this ${what}?`,
        message: what === "hint" ? "It disappears from the board for everyone except admins." : "It disappears for everyone except admins and its author.",
        confirmLabel: `Hide ${what}`,
        icon: EyeOff,
      };
  return (
    <ConfirmForm action={action} confirm={confirm} className="inline">
      <input type="hidden" name={field} value={id} />
      <input type="hidden" name="hidden" value={String(!hidden)} />
      <button type="submit" disabled={pending} className="cursor-pointer text-xs font-bold text-muted underline decoration-dotted hover:text-santa">
        {hidden ? "Unhide" : "Hide"}
      </button>
      {state.error && <span className="ml-2 text-xs text-santa">{state.error}</span>}
    </ConfirmForm>
  );
}

/** Admin only: deletes a hint (with its comments) or a comment for good. */
function AdminDelete({
  field,
  id,
  action: serverAction,
  what,
}: {
  field: "hintId" | "commentId";
  id: string;
  action: typeof adminDeleteHintAction;
  what: "hint" | "comment";
}) {
  const [state, action, pending] = useActionState(serverAction, {});
  return (
    <ConfirmForm
      action={action}
      confirm={{
        title: `Delete this ${what}?`,
        message:
          what === "hint"
            ? "It's removed for everyone, with all its comments. This can't be undone. (Hide it instead if you might want it back.)"
            : "It's removed for everyone. This can't be undone.",
        confirmLabel: `Delete ${what}`,
        icon: Trash2,
      }}
      className="inline"
    >
      <input type="hidden" name={field} value={id} />
      <button type="submit" disabled={pending} className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-santa/80 underline decoration-dotted hover:text-santa">
        <Trash2 className="size-3" aria-hidden /> Delete
      </button>
      {state.error && <span className="ml-2 text-xs text-santa">{state.error}</span>}
    </ConfirmForm>
  );
}
