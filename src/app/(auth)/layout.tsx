import type { ReactNode } from "react";
import { ChristmasTree } from "@/components/festive/christmas-tree";
import { Snowfall, StringLights } from "@/components/festive/effects";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate flex min-h-dvh flex-1 flex-col overflow-hidden bg-gradient-to-b from-pine-deep via-pine to-pine-light">
      <Snowfall count={60} />
      <StringLights count={30} className="relative z-10" />
      <div aria-hidden className="absolute top-1/3 left-1/2 -z-10 size-[40rem] -translate-x-1/2 rounded-full bg-gold/15 blur-3xl" />
      <main className="relative z-10 mx-auto grid w-full max-w-5xl flex-1 items-center gap-8 px-4 py-10 md:grid-cols-2">
        <div className="rise hidden text-cream md:block">
          <p className="text-xs font-bold tracking-[0.3em] text-gold uppercase">RBS · Secret Santa 2026</p>
          <h2 className="mt-3 font-script text-7xl leading-[0.9]">Santa is coming to RBS!</h2>
          <p className="mt-4 max-w-sm text-lg text-cream/80">Make a wishlist, spin the wheel to meet your Child, and keep the magic secret.</p>
          <div className="mt-6 w-56">
            <ChristmasTree />
          </div>
        </div>
        <div className="flex flex-col items-center gap-4">
          <p className="rise font-script text-4xl text-cream md:hidden">Secret Santa 2026</p>
          {children}
        </div>
      </main>
    </div>
  );
}
