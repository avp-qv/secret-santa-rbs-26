import { ExternalLink, NotebookPen } from "lucide-react";
import { linkLabel, splitLinks } from "@/lib/wishlist-links";

// How a wish's text, shop links and note are shown on every wishlist view
// (my list, everyone's lists and the mission card).

const chip =
  "inline-flex max-w-full items-center gap-1.5 rounded-full border border-pine/20 bg-pine/5 font-bold text-pine transition duration-200 ease-out-soft hover:-translate-y-0.5 hover:border-pine/40 hover:bg-pine/10 focus-visible:ring-4 focus-visible:ring-gold/40 focus-visible:outline-none active:scale-95";

function ShopLink({ href, label, size = "md" }: { href: string; label: string; size?: "sm" | "md" }) {
  return (
    <a
      href={href}
      target="_blank"
      // noreferrer: the shop never learns the visitor came from this site.
      rel="noopener noreferrer nofollow"
      title={href}
      className={`${chip} ${size === "md" ? "min-h-10 px-3.5 text-sm" : "px-2 py-0.5 align-baseline text-xs"}`}
    >
      <ExternalLink className={size === "md" ? "size-4 shrink-0" : "size-3 shrink-0"} aria-hidden />
      <span className="truncate">{label}</span>
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}

/** The wish itself; any URL pasted into it shows as a short link. */
export function WishText({ text, className = "" }: { text: string; className?: string }) {
  return (
    <p className={`font-semibold break-words ${className}`}>
      {splitLinks(text).map((part, i) =>
        "href" in part ? <ShopLink key={i} href={part.href} label={linkLabel(part.href)} size="sm" /> : part.text,
      )}
    </p>
  );
}

/** Shop links as short site names ("nike.com"), numbered when two share a site. */
export function WishLinks({ links }: { links: string[] }) {
  if (links.length === 0) return null;
  const labels = links.map(linkLabel);
  const seen = new Map<string, number>();
  return (
    <ul className="mt-2 flex flex-wrap gap-2" aria-label="Where to buy it">
      {links.map((href, i) => {
        const n = (seen.get(labels[i]) ?? 0) + 1;
        seen.set(labels[i], n);
        const repeated = labels.indexOf(labels[i]) !== labels.lastIndexOf(labels[i]);
        return (
          <li key={i} className="max-w-full">
            <ShopLink href={href} label={repeated ? `${labels[i]} · ${n}` : labels[i]} />
          </li>
        );
      })}
    </ul>
  );
}

export function WishNote({ note }: { note: string | null }) {
  if (!note) return null;
  return (
    <p className="mt-2 flex gap-2 rounded-xl bg-cream/80 px-3 py-2 text-sm whitespace-pre-line break-words text-ink/85">
      <NotebookPen className="mt-0.5 size-4 shrink-0 text-gold-ink" aria-hidden />
      <span className="min-w-0">
        <span className="sr-only">Note: </span>
        {note}
      </span>
    </p>
  );
}
