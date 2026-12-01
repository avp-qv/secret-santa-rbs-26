"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { SantaLoader } from "./santa-loader";

const here = (pathname: string, search: string) => `${pathname}?${new URLSearchParams(search).toString()}`;

/**
 * While a link click is loading the next page, the current page stays on
 * screen, blurred, with the little Santa on top. The overlay belongs to the
 * URL it was opened on, so it disappears as soon as the new page is shown.
 */
export function NavigationOverlay() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const current = here(pathname, search);
  const [pendingFrom, setPendingFrom] = useState<string | null>(null);
  const pending = pendingFrom === current;

  useEffect(() => {
    function onClick(e: MouseEvent) {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || (a.target && a.target !== "_self") || a.hasAttribute("download")) return;
      const to = new URL(a.href, location.href);
      // Other sites, the same page and in-page #anchors load nothing.
      if (to.origin !== location.origin || (to.pathname === location.pathname && to.search === location.search)) return;
      setPendingFrom(here(location.pathname, location.search));
    }
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  // Never leave the page covered if a navigation is abandoned.
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => setPendingFrom(null), 20_000);
    return () => clearTimeout(t);
  }, [pending]);

  if (!pending) return null;
  return (
    <div className="nav-overlay fixed inset-0 z-[60] flex items-center justify-center bg-cream/35 backdrop-blur-[3px]">
      <SantaLoader className="rounded-3xl bg-paper/90 px-6 py-5 shadow-[var(--shadow-lift)] ring-1 ring-gold/30" />
    </div>
  );
}
