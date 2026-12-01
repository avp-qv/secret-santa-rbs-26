"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Flag, LayoutDashboard, ScrollText, Settings, Shuffle, Siren, Users, UtensilsCrossed } from "lucide-react";

const ITEMS = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/admin/draw", label: "Draw", icon: Shuffle },
  { href: "/admin/people", label: "People", icon: Users },
  { href: "/admin/reports", label: "Reports", icon: Flag },
  { href: "/admin/dinner", label: "Dinner & activities", icon: UtensilsCrossed },
  { href: "/admin/settings", label: "Settings", icon: Settings },
  { href: "/admin/audit", label: "Audit log", icon: ScrollText },
];

export function AdminNav() {
  const pathname = usePathname();
  const isOn = (href: string, exact?: boolean) => (exact ? pathname === href : pathname.startsWith(href));
  return (
    <nav aria-label="Admin" className="flex flex-wrap items-center gap-2 border-b border-gold/30 pb-3">
      <span className="mr-1 text-xs font-bold tracking-[0.2em] text-gold-ink uppercase">Admin</span>
      {ITEMS.map(({ href, label, icon: Icon, exact }) => {
        const on = isOn(href, exact);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? "page" : undefined}
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-3 text-sm font-bold transition duration-200 ease-out-soft ${
              on ? "bg-pine text-cream shadow-[var(--shadow-soft)]" : "bg-paper text-ink hover:bg-cream"
            }`}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Link>
        );
      })}
      {/* Deliberately quiet: emergency access is not part of the normal admin flow. */}
      <Link
        href="/admin/emergency"
        aria-current={isOn("/admin/emergency") ? "page" : undefined}
        className={`ml-auto inline-flex min-h-11 items-center gap-1.5 px-2 text-xs font-bold underline-offset-4 transition hover:text-santa hover:underline ${
          isOn("/admin/emergency") ? "text-santa" : "text-muted"
        }`}
      >
        <Siren className="size-3.5" aria-hidden /> Emergency access
      </Link>
    </nav>
  );
}
