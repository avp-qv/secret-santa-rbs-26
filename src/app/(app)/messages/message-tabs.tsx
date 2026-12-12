"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Poller } from "@/components/poller";
import { Badge } from "@/components/ui";
import { markThreadReadAction, pollMessagesAction } from "./actions";

type Side = "santa" | "child";
type Tab = Side | "group";

// Ids that were unread when first shown. Kept in state so the "New" labels stay
// for this visit even after the read refresh re-renders the page.
const SeenAsNew = createContext<ReadonlySet<string>>(new Set());

export function NewBadge({ id }: { id: string }) {
  return useContext(SeenAsNew).has(id) ? <Badge tone="solid">New</Badge> : null;
}

/** Refreshes the page when the caller's conversations change; paused while the tab is hidden. */
export function MessagePoller({ token }: { token: string }) {
  return <Poller token={token} poll={pollMessagesAction} />;
}

/**
 * Two-panel tab switcher (my Santa / my Child). Both panels are server-rendered;
 * switching just cross-fades. Showing a panel marks its messages read (only then,
 * never on render or prefetch) and clears the unread badges at once.
 */
export function MessageTabs({
  santaPanel,
  childPanel,
  groupPanel,
  newSanta,
  newChild,
}: {
  santaPanel: ReactNode;
  childPanel: ReactNode;
  groupPanel: ReactNode;
  newSanta: string[];
  newChild: string[];
}) {
  const [tab, setTab] = useState<Tab>(newChild.length > 0 && newSanta.length === 0 ? "child" : "santa");
  const [seenAsNew, setSeenAsNew] = useState<ReadonlySet<string>>(() => new Set([...newSanta, ...newChild]));
  const fresh = [...newSanta, ...newChild].filter((id) => !seenAsNew.has(id));
  if (fresh.length > 0) setSeenAsNew(new Set([...seenAsNew, ...fresh]));

  const marking = useRef(false);
  const activeNew = tab === "santa" ? newSanta.length : tab === "child" ? newChild.length : 0;
  useEffect(() => {
    if (tab === "group" || activeNew === 0 || marking.current) return;
    marking.current = true;
    markThreadReadAction(tab)
      .catch(() => {})
      .finally(() => {
        marking.current = false;
      });
  }, [tab, activeNew]);

  const tabs = [
    { id: "santa" as const, label: "My Santa", badge: tab === "santa" ? 0 : newSanta.length },
    { id: "child" as const, label: "My Child", badge: tab === "child" ? 0 : newChild.length },
    { id: "group" as const, label: "Group chat", badge: 0 },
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
              onClick={() => setTab(t.id)}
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
            {t.id === "santa" ? santaPanel : t.id === "child" ? childPanel : groupPanel}
          </div>
        ))}
      </div>
    </SeenAsNew>
  );
}
