"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { BookOpen, ChevronDown, Gift, Heart, House, KeyRound, Lightbulb, LogOut, Menu, MessagesSquare, PartyPopper, ShieldCheck, Sparkles, UtensilsCrossed, X } from "lucide-react";
import { logoutAction } from "@/app/(auth)/actions";

const NAV = [
  { href: "/", label: "Home", icon: House, match: (p: string) => p === "/" },
  { href: "/mission", label: "My mission", icon: Sparkles, match: (p: string) => p.startsWith("/mission") },
  { href: "/wishlist", label: "Wishlists", icon: Gift, match: (p: string) => p.startsWith("/wishlist") },
  { href: "/messages", label: "Messages", icon: MessagesSquare, match: (p: string) => p.startsWith("/messages") },
  { href: "/hints", label: "Hint Board", icon: Lightbulb, match: (p: string) => p.startsWith("/hints") },
  { href: "/reveal", label: "Reveal", icon: PartyPopper, match: (p: string) => p.startsWith("/reveal") },
  { href: "/dinner", label: "Team Dinner", icon: UtensilsCrossed, match: (p: string) => p.startsWith("/dinner") },
  { href: "/thanks", label: "Thanks Santa", icon: Heart, match: (p: string) => p.startsWith("/thanks") },
  { href: "/rules", label: "Rules", icon: BookOpen, match: (p: string) => p.startsWith("/rules") },
];

function useDismiss(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

function Count({ n }: { n: number }) {
  if (n <= 0) return null;
  return (
    <span className="pop ml-1 inline-flex min-w-5 items-center justify-center rounded-full bg-berry px-1.5 text-[11px] leading-5 font-bold text-white">
      <span className="sr-only">, </span>
      {n > 9 ? "9+" : n}
      <span className="sr-only"> new</span>
    </span>
  );
}

export function MainNav({ unread }: { unread: number }) {
  const pathname = usePathname();
  return (
    // Nine tabs need about 1050px without icons: the bar shows from 1100px, and the icons only from 2xl (where the header is wider).
    <ul className="hidden min-w-0 items-center gap-0.5 min-[1100px]:flex 2xl:gap-1">
      {NAV.map(({ href, label, icon: Icon, match }) => {
        const on = match(pathname);
        return (
          <li key={href}>
            <Link
              href={href}
              aria-current={on ? "page" : undefined}
              className={`relative inline-flex min-h-10 items-center gap-2 rounded-xl px-2 text-sm font-semibold whitespace-nowrap transition duration-200 ease-out-soft 2xl:px-3 ${
                on ? "bg-white/12 text-gold" : "text-cream/85 hover:bg-white/8 hover:text-cream"
              }`}
            >
              <Icon className="hidden size-4 shrink-0 2xl:block" aria-hidden />
              {label}
              {href === "/messages" && <Count n={unread} />}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function MobileNav({ unread, isAdmin }: { unread: number; isAdmin: boolean }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const ref = useDismiss(open, close);

  return (
    <div ref={ref} className="min-[1100px]:hidden">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => setOpen((o) => !o)}
        className="relative inline-flex size-11 cursor-pointer items-center justify-center rounded-xl text-cream transition duration-200 ease-out-soft hover:bg-white/10 active:scale-95"
      >
        {open ? <X className="size-6" aria-hidden /> : <Menu className="size-6" aria-hidden />}
        <span className="sr-only">Menu</span>
        {!open && unread > 0 && <span className="absolute top-2 right-2 size-2.5 rounded-full bg-berry ring-2 ring-pine" aria-hidden />}
      </button>
      <div
        id="mobile-menu"
        className={`absolute inset-x-3 top-[calc(100%+14px)] z-50 origin-top rounded-3xl border border-gold/30 bg-paper p-2 shadow-[var(--shadow-lift)] transition duration-200 ease-out-soft ${
          open ? "visible translate-y-0 scale-100 opacity-100" : "invisible -translate-y-2 scale-[0.98] opacity-0"
        }`}
      >
        <ul>
          {[...NAV, ...(isAdmin ? [{ href: "/admin", label: "Admin", icon: ShieldCheck, match: (p: string) => p.startsWith("/admin") }] : [])].map(
            ({ href, label, icon: Icon, match }) => {
              const on = match(pathname);
              return (
                <li key={href}>
                  <Link
                    href={href}
                    onClick={close}
                    aria-current={on ? "page" : undefined}
                    className={`flex min-h-12 items-center gap-3 rounded-2xl px-4 font-semibold transition duration-200 ${on ? "bg-pine text-cream" : "text-ink hover:bg-cream"}`}
                  >
                    <Icon className="size-5" aria-hidden />
                    {label}
                    {href === "/messages" && <Count n={unread} />}
                  </Link>
                </li>
              );
            },
          )}
        </ul>
      </div>
    </div>
  );
}

export function UserMenu({ name, isAdmin }: { name: string; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const ref = useDismiss(open, close);
  const initials = name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const item = "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl px-3 text-left font-semibold text-ink transition duration-200 hover:bg-cream";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full py-1 pr-1 pl-1 text-cream sm:pr-2 transition duration-200 ease-out-soft hover:bg-white/10 active:scale-[0.97]"
      >
        <span className="inline-flex size-9 items-center justify-center rounded-full bg-gold font-bold text-pine-deep">{initials}</span>
        {/* Next to nine tabs there's no room for the name on desktop; the menu shows it. */}
        <span className="hidden max-w-32 truncate text-sm font-semibold sm:inline min-[1100px]:sr-only">{name}</span>
        <ChevronDown className={`hidden size-4 sm:block transition duration-200 ${open ? "rotate-180" : ""}`} aria-hidden />
      </button>
      <div
        role="menu"
        className={`absolute right-0 top-[calc(100%+10px)] z-50 w-56 origin-top-right rounded-2xl border border-gold/30 bg-paper p-1.5 shadow-[var(--shadow-lift)] transition duration-200 ease-out-soft ${
          open ? "visible scale-100 opacity-100" : "invisible scale-95 opacity-0"
        }`}
      >
        <p className="truncate border-b border-gold/25 px-3 pt-1.5 pb-2.5 text-sm">
          <span className="block text-xs text-muted">Signed in as</span>
          <span className="font-bold text-ink">{name}</span>
        </p>
        {isAdmin && (
          <Link role="menuitem" href="/admin" onClick={close} className={item}>
            <ShieldCheck className="size-4 text-pine" aria-hidden /> Admin
          </Link>
        )}
        <Link role="menuitem" href="/change-password" onClick={close} className={item}>
          <KeyRound className="size-4 text-pine" aria-hidden /> Change password
        </Link>
        <form action={logoutAction}>
          <button role="menuitem" type="submit" className={`${item} text-santa`}>
            <LogOut className="size-4" aria-hidden /> Log out
          </button>
        </form>
      </div>
    </div>
  );
}
