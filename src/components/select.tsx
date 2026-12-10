"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";
import { inputClass } from "./ui";

export type SelectOption = { value: string; label: string; hint?: string };

/**
 * A themed replacement for <select> (the WAI-ARIA "select-only combobox").
 * The value is submitted through a hidden input, so it drops into forms and
 * server actions exactly like a native select. Wrap it in a <label> (or pass
 * aria-label) for its name.
 *
 * Keyboard: Enter / Space / arrows open it; arrows, Home and End move;
 * Enter, Space or Tab pick; Escape closes; typing jumps to a matching option.
 */
export function Select({
  name,
  options,
  defaultValue,
  placeholder = "Choose…",
  className = "",
  onChange,
  "aria-label": ariaLabel,
}: {
  name: string;
  options: SelectOption[];
  defaultValue?: string;
  placeholder?: string;
  className?: string;
  onChange?: (value: string) => void;
  "aria-label"?: string;
}) {
  const id = useId();
  const [value, setValue] = useState(defaultValue ?? "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const [host, setHost] = useState<HTMLElement | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: "", at: 0 });

  const selectedIndex = options.findIndex((o) => o.value === value);
  const selected = options[selectedIndex];

  // The list lives in a portal on <body> (so no card's overflow or stacking can
  // clip or cover it), placed under the field, or above it when there's no room.
  // Inside a modal <dialog> it goes into the dialog instead: everything outside
  // an open modal is inert and drawn underneath it.
  function place() {
    const r = button.current?.getBoundingClientRect();
    if (!r) return;
    const vw = document.documentElement.clientWidth;
    const below = window.innerHeight - r.bottom;
    const up = below < 280 && r.top > below;
    const left = Math.max(8, Math.min(r.left, vw - Math.max(r.width, 200) - 8));
    setPos({
      left,
      minWidth: r.width,
      maxWidth: vw - left - 8,
      maxHeight: Math.max(160, Math.min(288, (up ? r.top : below) - 16)),
      ...(up ? { bottom: window.innerHeight - r.top + 8, transformOrigin: "bottom" } : { top: r.bottom + 8, transformOrigin: "top" }),
    });
  }

  function show(index = Math.max(0, selectedIndex)) {
    place();
    setHost(root.current?.closest("dialog") ?? document.body);
    setActive(index);
    setOpen(true);
  }

  function pick(index: number) {
    const o = options[index];
    if (o && o.value !== value) {
      setValue(o.value);
      onChange?.(o.value);
    }
    setOpen(false);
  }

  // Close on a click or tap anywhere else; follow the field while the page scrolls.
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!root.current?.contains(t) && !list.current?.contains(t)) setOpen(false);
    };
    let frame = 0;
    const follow = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    document.addEventListener("pointerdown", away);
    window.addEventListener("scroll", follow, { capture: true, passive: true });
    window.addEventListener("resize", follow, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("scroll", follow, { capture: true });
      window.removeEventListener("resize", follow);
    };
  }, [open]);

  // Keep the highlighted option in view while moving with the keyboard.
  useEffect(() => {
    if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active]);

  function typeAhead(key: string) {
    const now = Date.now();
    typed.current = { text: (now - typed.current.at < 600 ? typed.current.text : "") + key.toLowerCase(), at: now };
    const start = open ? active : Math.max(0, selectedIndex);
    const n = options.length;
    for (let k = 1; k <= n; k++) {
      const i = (start + (typed.current.text.length > 1 ? k - 1 : k)) % n;
      if (options[i].label.toLowerCase().startsWith(typed.current.text)) return i;
    }
    return -1;
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    const last = options.length - 1;
    if (!open) {
      if (["Enter", " ", "ArrowDown", "ArrowUp"].includes(e.key)) {
        e.preventDefault();
        show();
      } else if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        show(e.key === "Home" ? 0 : last);
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const i = typeAhead(e.key);
        if (i >= 0) pick(i);
      }
      return;
    }
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        setActive((a) => Math.min(last, a + 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setActive((a) => Math.max(0, a - 1));
        break;
      case "Home":
      case "PageUp":
        e.preventDefault();
        setActive(0);
        break;
      case "End":
      case "PageDown":
        e.preventDefault();
        setActive(last);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        pick(active);
        break;
      case "Tab":
        pick(active);
        break;
      case "Escape":
        e.preventDefault();
        setOpen(false);
        break;
      default:
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          const i = typeAhead(e.key);
          if (i >= 0) setActive(i);
        }
    }
  }

  return (
    <div ref={root} className={`relative ${className}`}>
      <input type="hidden" name={name} value={value} />
      <button
        ref={button}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-${active}` : undefined}
        aria-label={ariaLabel}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKeyDown}
        className={`${inputClass} flex h-11 cursor-pointer items-center justify-between gap-2 text-left ${open ? "border-pine ring-4 ring-gold/30" : ""}`}
      >
        <span className={`truncate ${selected ? "" : "text-muted/70"}`}>{selected?.label ?? placeholder}</span>
        <ChevronDown className={`size-4 shrink-0 text-muted transition duration-200 ease-out-soft ${open ? "rotate-180 text-pine" : ""}`} aria-hidden />
      </button>
      {open &&
        host &&
        createPortal(
          <ul
            ref={list}
            id={`${id}-list`}
            role="listbox"
            tabIndex={-1}
            style={pos}
            className="select-pop fixed z-50 w-max overflow-auto rounded-2xl border border-gold/40 bg-paper p-1.5 shadow-[var(--shadow-lift)]"
          >
            {options.map((o, i) => {
              const isSelected = o.value === value;
              return (
                <li
                  key={o.value}
                  id={`${id}-${i}`}
                  role="option"
                  aria-selected={isSelected}
                  onPointerEnter={() => setActive(i)}
                  // Keep focus on the combobox while choosing with the mouse.
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => {
                    pick(i);
                    button.current?.focus();
                  }}
                  className={`flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors duration-150 ${
                    i === active ? "bg-cream text-ink" : ""
                  } ${isSelected ? "font-bold text-pine" : "font-semibold"}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block">{o.label}</span>
                    {o.hint && <span className="block text-xs font-medium text-muted">{o.hint}</span>}
                  </span>
                  <Check className={`size-4 shrink-0 text-santa ${isSelected ? "opacity-100" : "opacity-0"}`} aria-hidden />
                </li>
              );
            })}
          </ul>,
          host,
        )}
    </div>
  );
}
