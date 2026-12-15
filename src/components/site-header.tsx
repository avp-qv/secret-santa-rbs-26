import Link from "next/link";
import { Megaphone } from "lucide-react";
import { EffectsToggle } from "./festive/effects-toggle";
import { StringLights, TreeLogo } from "./festive/effects";
import { MainNav, MobileNav, UserMenu } from "./site-nav";

function Brand() {
  return (
    <Link href="/" className="mr-auto inline-flex min-w-0 items-center gap-2 rounded-xl px-1 transition duration-200 hover:opacity-90">
      <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/10 sm:size-10">
        <TreeLogo className="size-7" />
      </span>
      <span className="min-w-0 leading-none">
        <span className="block truncate font-script text-xl whitespace-nowrap text-cream sm:text-2xl">Secret Santa</span>
        <span className="block text-[10px] font-bold tracking-[0.2em] text-gold uppercase">RBS · 2026</span>
      </span>
    </Link>
  );
}

/** Same bar, without the per-user parts, while the session is still being checked. */
export function SiteHeaderFallback() {
  return (
    <header style={{ viewTransitionName: "site-header" }} className="relative z-40">
      <div className="bg-gradient-to-b from-pine-deep to-pine text-cream">
        <div className="relative mx-auto flex max-w-7xl items-center gap-2 px-3 py-2.5 sm:px-5 2xl:max-w-[96rem]">
          <Brand />
          <span aria-hidden className="hidden gap-2 min-[1100px]:flex">
            {[64, 72, 60, 76, 58].map((w, i) => (
              <span key={i} className="h-9 animate-pulse rounded-xl bg-white/10" style={{ width: w }} />
            ))}
          </span>
          <span aria-hidden className="ml-1 size-10 animate-pulse rounded-xl bg-white/10" />
        </div>
      </div>
      <StringLights className="-mt-1" />
    </header>
  );
}

export function SiteHeader({
  name,
  isAdmin,
  unread,
  announcement,
}: {
  name: string;
  isAdmin: boolean;
  unread: number;
  announcement: string;
}) {
  return (
    // Named so page transitions leave the header in place.
    <header style={{ viewTransitionName: "site-header" }} className="relative z-40">
      <div className="bg-gradient-to-b from-pine-deep to-pine text-cream">
        <nav aria-label="Main" className="relative mx-auto flex max-w-7xl items-center gap-1 px-3 py-2.5 sm:gap-2 sm:px-5 2xl:max-w-[96rem]">
          <Brand />
          <MainNav unread={unread} />
          <div className="flex shrink-0 items-center sm:ml-1 sm:gap-1">
            <EffectsToggle />
            <UserMenu name={name} isAdmin={isAdmin} />
            <MobileNav unread={unread} isAdmin={isAdmin} />
          </div>
        </nav>
      </div>
      <StringLights className="-mt-1" />
      {announcement && (
        <div role="status" className="mx-auto -mt-1 max-w-6xl px-3 sm:px-5">
          <p className="rise flex items-start gap-2 rounded-2xl border border-gold/40 bg-gold/15 px-4 py-2.5 text-sm whitespace-pre-wrap">
            <Megaphone className="mt-0.5 size-4 shrink-0 text-gold-ink" aria-hidden />
            {announcement}
          </p>
        </div>
      )}
    </header>
  );
}
