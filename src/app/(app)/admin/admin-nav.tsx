"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { Flag, LayoutDashboard, MessageSquareHeart, ScrollText, Settings, ShieldCheck, Shuffle, Siren, Users, UtensilsCrossed, type LucideIcon } from "lucide-react";

type Item = { href: string; label: string; icon: LucideIcon; exact?: boolean };

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: "Run the event",
    items: [
      { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
      { href: "/admin/draw", label: "Draw", icon: Shuffle },
      { href: "/admin/people", label: "People", icon: Users },
    ],
  },
  {
    title: "Community",
    items: [
      { href: "/admin/reports", label: "Reports", icon: Flag },
      { href: "/admin/feedback", label: "Feedback", icon: MessageSquareHeart },
      { href: "/admin/dinner", label: "Dinner & activities", icon: UtensilsCrossed },
    ],
  },
  {
    title: "Setup",
    items: [
      { href: "/admin/settings", label: "Settings", icon: Settings },
      { href: "/admin/audit", label: "Audit log", icon: ScrollText },
    ],
  },
];

/**
 * Admin sub-nav: a sticky, grouped sidebar on wide screens and a single
 * scrollable row of pills on small ones.
 */
export function AdminNav() {
  const pathname = usePathname();
  const isOn = (href: string, exact?: boolean) => (exact ? pathname === href : pathname.startsWith(href));
  const emergencyOn = isOn("/admin/emergency");
  const scroller = useRef<HTMLDivElement>(null);

  // On phones the pills scroll sideways: bring the current page's pill into view.
  useEffect(() => {
    const box = scroller.current;
    const on = box?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!box || !on || box.scrollWidth <= box.clientWidth) return;
    box.scrollTo({ left: on.offsetLeft - (box.clientWidth - on.offsetWidth) / 2 });
  }, [pathname]);

  return (
    <nav aria-label="Admin" className="rise min-w-0 lg:sticky lg:top-6 lg:self-start">
      <div
        ref={scroller}
        className="relative -mx-3 overflow-x-auto px-3 pb-1 [mask-image:linear-gradient(to_right,black_85%,transparent)] [scrollbar-width:none] sm:-mx-5 sm:px-5 lg:mx-0 lg:overflow-visible lg:px-0 lg:[mask-image:none]"
      >
        <div className="flex w-max items-center gap-2 lg:w-auto lg:flex-col lg:items-stretch lg:gap-5 lg:rounded-3xl lg:border lg:border-gold/35 lg:bg-paper lg:p-3 lg:shadow-[var(--shadow-soft)]">
          <p className="hidden items-center gap-2 px-2 pt-1 text-xs font-bold tracking-[0.2em] text-gold-ink uppercase lg:flex">
            <ShieldCheck className="size-4" aria-hidden /> Admin
          </p>
          {GROUPS.map((g) => (
            <div key={g.title} className="flex items-center gap-2 lg:flex-col lg:items-stretch lg:gap-1">
              <p className="hidden px-3 text-[11px] font-bold tracking-wider text-muted uppercase lg:block">{g.title}</p>
              {g.items.map(({ href, label, icon: Icon, exact }) => {
                const on = isOn(href, exact);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={on ? "page" : undefined}
                    className={`group inline-flex min-h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-bold whitespace-nowrap transition duration-200 ease-out-soft active:scale-[0.97] ${
                      on ? "bg-pine text-cream shadow-[var(--shadow-soft)]" : "bg-paper text-ink hover:bg-cream lg:bg-transparent"
                    }`}
                  >
                    <span
                      className={`inline-flex size-7 items-center justify-center rounded-lg transition duration-200 ${
                        on ? "bg-white/10 text-gold" : "bg-pine/5 text-pine group-hover:bg-pine/10"
                      }`}
                    >
                      <Icon className="size-4" aria-hidden />
                    </span>
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
          {/* Deliberately quiet: emergency access is not part of the normal admin flow. */}
          <Link
            href="/admin/emergency"
            aria-current={emergencyOn ? "page" : undefined}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl px-3 text-xs font-bold whitespace-nowrap underline-offset-4 transition hover:text-santa hover:underline lg:border-t lg:border-gold/30 lg:pt-3 ${
              emergencyOn ? "text-santa" : "text-muted"
            }`}
          >
            <Siren className="size-3.5" aria-hidden /> Emergency access
          </Link>
        </div>
      </div>
    </nav>
  );
}
