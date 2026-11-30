"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Badge } from "@/components/ui";
import { markInboxReadAction } from "./actions";

// The ids that were unread when the page was first shown. Kept in state so the
// "New" labels stay for this visit even after the read refresh re-renders the page.
const SeenAsNew = createContext<ReadonlySet<string>>(new Set());

export function NewBadge({ id }: { id: string }) {
  return useContext(SeenAsNew).has(id) ? <Badge tone="solid">New</Badge> : null;
}

/**
 * Two-panel tab switcher. Both panels are server-rendered; switching just cross-fades.
 * Opening "From my Child" marks the inbox read (only then, never on render or
 * prefetch) and clears the unread badges at once.
 */
export function MessageTabs({ toSanta, fromChild, newIds }: { toSanta: ReactNode; fromChild: ReactNode; newIds: string[] }) {
  const [seenAsNew] = useState<ReadonlySet<string>>(() => new Set(newIds));
  const [tab, setTab] = useState<"santa" | "child">(newIds.length > 0 ? "child" : "santa");
  // Whether "From my Child" has been shown during this visit.
  const [opened, setOpened] = useState(newIds.length > 0);
  const marking = useRef(false);
  const unread = opened ? 0 : newIds.length;

  useEffect(() => {
    if (!opened || newIds.length === 0 || marking.current) return;
    marking.current = true;
    markInboxReadAction()
      .catch(() => setOpened(false))
      .finally(() => {
        marking.current = false;
      });
  }, [opened, newIds.length]);

  const tabs = [
    { id: "santa" as const, label: "To my Santa" },
    { id: "child" as const, label: "From my Child", badge: unread },
  ];
  return (
    <SeenAsNew value={seenAsNew}>
      <div className="space-y-5">
        <div role="tablist" aria-label="Messages" className="rise inline-flex rounded-2xl border border-gold/40 bg-paper p-1 shadow-[var(--shadow-soft)]">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => {
                setTab(t.id);
                if (t.id === "child") setOpened(true);
              }}
              className={`inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl px-4 text-sm font-bold transition duration-200 ease-out-soft ${
                tab === t.id ? "bg-pine text-cream shadow-[var(--shadow-soft)]" : "text-muted hover:bg-cream hover:text-ink"
              }`}
            >
              {t.label}
              {t.badge ? <span className="pop rounded-full bg-berry px-1.5 text-[11px] leading-5 text-white">{t.badge}</span> : null}
            </button>
          ))}
        </div>
        {tabs.map((t) => (
          <div key={t.id} role="tabpanel" id={`panel-${t.id}`} aria-labelledby={`tab-${t.id}`} hidden={tab !== t.id} className={tab === t.id ? "pop" : ""}>
            {t.id === "santa" ? toSanta : fromChild}
          </div>
        ))}
      </div>
    </SeenAsNew>
  );
}
