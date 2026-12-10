"use client";

import { createContext, useContext, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { inputClass } from "@/components/ui";
import { mentionAtCaret, splitMentions } from "@/lib/mentions";

export type Member = { username: string; displayName: string; isMe: boolean };

type Directory = { list: Member[]; byUsername: Map<string, Member> };

const Members = createContext<Directory>({ list: [], byUsername: new Map() });

/** Everyone who can be @mentioned (all active members), for the whole board. */
export function MembersProvider({ members, children }: { members: Member[]; children: ReactNode }) {
  const value = useMemo(() => ({ list: members, byUsername: new Map(members.map((m) => [m.username, m])) }), [members]);
  return <Members value={value}>{children}</Members>;
}

export function useMembers(): Directory {
  return useContext(Members);
}

const AVATARS = ["bg-santa text-white", "bg-pine text-cream", "bg-gold text-pine-deep", "bg-pine-light text-cream", "bg-berry text-white"];

/** Integer string hash (same on server and browser, so hydration is stable). */
export function hashOf(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function Avatar({ username, name, className = "size-8 text-xs" }: { username: string; name: string; className?: string }) {
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${AVATARS[hashOf(username) % AVATARS.length]} ${className}`}>
      {initialsOf(name)}
    </span>
  );
}

/** Plain text with known @usernames shown as name chips. React escapes everything; no HTML is ever parsed. */
export function MentionText({ text }: { text: string }) {
  const { byUsername } = useMembers();
  return (
    <>
      {splitMentions(text, (u) => byUsername.has(u)).map((p, i) => {
        if ("text" in p) return <span key={i}>{p.text}</span>;
        const m = byUsername.get(p.username)!;
        return (
          <span
            key={i}
            title={`@${m.username}`}
            className={`mx-px rounded-md box-decoration-clone px-1 font-sans text-[0.82em] font-bold ${
              m.isMe ? "bg-gold/30 text-gold-ink" : "bg-pine/10 text-pine"
            }`}
          >
            @{m.displayName}
          </span>
        );
      })}
    </>
  );
}

/**
 * A textarea where typing "@" suggests teammates. Arrow keys move, Enter or Tab
 * pick, Escape closes. Picking inserts "@username " at the caret.
 */
export function MentionTextarea({
  name,
  value,
  onChange,
  maxLength,
  rows = 3,
  placeholder,
  label,
  autoFocus,
  className = "",
}: {
  name: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  rows?: number;
  placeholder?: string;
  label: string;
  autoFocus?: boolean;
  className?: string;
}) {
  const { list } = useMembers();
  const id = useId();
  const area = useRef<HTMLTextAreaElement>(null);
  const [at, setAt] = useState<{ start: number; query: string } | null>(null);
  const [active, setActive] = useState(0);

  const options = useMemo(() => {
    if (!at) return [];
    const q = at.query;
    return list
      .filter((m) => !q || m.username.startsWith(q) || m.displayName.toLowerCase().split(/\s+/).some((w) => w.startsWith(q)))
      .slice(0, 6);
  }, [at, list]);
  const open = at !== null && options.length > 0;

  function sync(text: string, caret: number | null) {
    const next = caret === null ? null : mentionAtCaret(text, caret);
    setAt(next);
    if (next?.query !== at?.query) setActive(0);
  }

  function pick(m: Member) {
    const el = area.current;
    if (!el || !at) return;
    const caret = el.selectionStart ?? value.length;
    const insert = `@${m.username} `;
    const next = (value.slice(0, at.start) + insert + value.slice(caret)).slice(0, maxLength);
    onChange(next);
    setAt(null);
    const pos = Math.min(at.start + insert.length, next.length);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(pos, pos);
    });
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (!open) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => (a + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      pick(options[active]);
    } else if (e.key === "Escape") {
      // Close the suggestions, not the dialog around them.
      e.preventDefault();
      e.stopPropagation();
      setAt(null);
    }
  }

  return (
    <div className={`relative ${className}`}>
      <textarea
        ref={area}
        name={name}
        value={value}
        rows={rows}
        maxLength={maxLength}
        placeholder={placeholder}
        aria-label={label}
        autoFocus={autoFocus}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        onChange={(e) => {
          onChange(e.target.value);
          sync(e.target.value, e.target.selectionStart);
        }}
        onSelect={(e) => sync(e.currentTarget.value, e.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
        onBlur={() => setAt(null)}
        className={`${inputClass} block resize-none`}
      />
      {open && (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label="Mention someone"
          className="select-pop absolute inset-x-0 top-full z-30 mt-1.5 max-h-64 overflow-auto rounded-2xl border border-gold/40 bg-paper p-1.5 shadow-[var(--shadow-lift)]"
        >
          {options.map((m, i) => (
            <li
              key={m.username}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === active}
              onPointerEnter={() => setActive(i)}
              // Keep the caret in the textarea while choosing with the mouse.
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => pick(m)}
              className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-1.5 text-sm transition-colors duration-150 ${i === active ? "bg-cream" : ""}`}
            >
              <Avatar username={m.username} name={m.displayName} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold text-ink">
                  {m.displayName}
                  {m.isMe && <span className="ml-1 font-semibold text-muted">(you)</span>}
                </span>
                <span className="block truncate text-xs text-muted">@{m.username}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
