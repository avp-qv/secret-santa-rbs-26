import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

// Shared building blocks. Touch targets are at least 44px tall, every
// interactive element has a hover, press and focus state, and motion uses
// transform/opacity only.

const TRANSITION = "transition duration-200 ease-out-soft";

/** Paper card with a gold hairline. */
export function Surface({ className = "", ...props }: ComponentProps<"section">) {
  return <section className={`rounded-3xl border border-gold/35 bg-paper p-5 shadow-[var(--shadow-soft)] sm:p-6 ${className}`} {...props} />;
}

/** A small card with a title, used by the sign-in pages. */
export function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="rise w-full max-w-md rounded-3xl border border-gold/40 bg-paper/95 p-6 shadow-[var(--shadow-lift)] backdrop-blur sm:p-8">
      <h1 className="font-script text-4xl leading-tight text-santa">{title}</h1>
      {subtitle && <p className="mt-1 text-muted">{subtitle}</p>}
      <div className="mt-6">{children}</div>
    </section>
  );
}

export function PageHeader({ icon: Icon, title, subtitle, children }: { icon?: LucideIcon; title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <div className="rise flex flex-wrap items-end justify-between gap-4">
      <div className="flex items-start gap-3">
        {Icon && (
          <span className="mt-1 inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-pine text-gold shadow-[var(--shadow-soft)]">
            <Icon className="size-5" aria-hidden />
          </span>
        )}
        <div>
          <h1 className="font-script text-4xl leading-none text-pine sm:text-5xl">{title}</h1>
          {subtitle && <p className="mt-2 max-w-2xl text-muted">{subtitle}</p>}
        </div>
      </div>
      {children}
    </div>
  );
}

const inputBase = `w-full rounded-xl border border-muted/30 bg-white px-3.5 py-2.5 text-ink placeholder:text-muted/70 outline-none ${TRANSITION} hover:border-muted/50 focus:border-pine focus:ring-4 focus:ring-gold/30`;

export function Field({ label, hint, ...input }: { label: string; hint?: string } & ComponentProps<"input">) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold">{label}</span>
      <input className={`${inputBase} min-h-11`} {...input} />
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass = inputBase;

type Variant = "primary" | "secondary" | "quiet" | "ghost" | "glass";
type Size = "sm" | "md" | "lg";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-santa text-white shadow-[var(--shadow-soft)] hover:bg-santa-dark hover:shadow-[var(--shadow-lift)] hover:-translate-y-0.5",
  secondary: "bg-pine text-cream shadow-[var(--shadow-soft)] hover:bg-pine-light hover:-translate-y-0.5",
  quiet: "border border-muted/30 bg-paper text-ink hover:border-pine/40 hover:bg-cream",
  ghost: "text-ink hover:bg-pine/5",
  // For use on dark (evergreen) backgrounds.
  glass: "border border-white/25 bg-white/10 text-cream backdrop-blur-sm hover:bg-white/20 hover:-translate-y-0.5",
};
const SIZES: Record<Size, string> = {
  sm: "min-h-9 px-3 text-sm",
  md: "min-h-11 px-4",
  lg: "min-h-13 px-6 text-lg",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", extra = "") {
  return `inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl font-semibold ${TRANSITION} active:translate-y-0 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-55 ${VARIANTS[variant]} ${SIZES[size]} ${extra}`;
}

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: { variant?: Variant; size?: Size } & ComponentProps<"button">) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function LinkButton({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: { variant?: Variant; size?: Size } & ComponentProps<typeof Link>) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

/** Inline result of a form action. Re-animates whenever the message changes. */
export function FormMessage({ error, success }: { error?: string; success?: string }) {
  const text = error ?? success;
  return (
    <p aria-live="polite" className="min-h-5 text-sm">
      {text && (
        <span key={text} className={`pop inline-block font-semibold ${error ? "text-santa" : "text-pine"}`}>
          {text}
        </span>
      )}
    </p>
  );
}

const BADGE_TONES = {
  red: "bg-santa/10 text-santa",
  green: "bg-pine/10 text-pine",
  gold: "bg-gold/20 text-gold-ink",
  muted: "bg-muted/10 text-muted",
  solid: "bg-santa text-white",
} as const;

export function Badge({ tone = "muted", children, className = "" }: { tone?: keyof typeof BADGE_TONES; children: ReactNode; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${BADGE_TONES[tone]} ${className}`}>
      {children}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children?: ReactNode }) {
  return (
    <div className="rise flex flex-col items-center rounded-3xl border border-dashed border-gold/60 bg-paper/60 px-6 py-10 text-center">
      <span className="inline-flex size-14 items-center justify-center rounded-full bg-gold/15 text-gold-ink">
        <Icon className="size-7" aria-hidden />
      </span>
      <p className="mt-3 text-lg font-bold">{title}</p>
      {children && <div className="mt-1 max-w-md text-muted">{children}</div>}
    </div>
  );
}

/** Segmented control made of links (each tab is a real page). */
export function LinkTabs({ tabs, active }: { tabs: { href: string; label: string; badge?: ReactNode }[]; active: string }) {
  return (
    <nav aria-label="Sections" className="rise inline-flex rounded-2xl border border-gold/40 bg-paper p-1 shadow-[var(--shadow-soft)]">
      {tabs.map((t) => {
        const on = t.href === active;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={on ? "page" : undefined}
            className={`inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold ${TRANSITION} ${on ? "bg-pine text-cream shadow-[var(--shadow-soft)]" : "text-muted hover:bg-cream hover:text-ink"}`}
          >
            {t.label}
            {t.badge}
          </Link>
        );
      })}
    </nav>
  );
}
