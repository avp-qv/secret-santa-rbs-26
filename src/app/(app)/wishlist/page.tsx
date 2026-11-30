import { Gift, Lock } from "lucide-react";
import { Page } from "@/components/page";
import { EmptyState, LinkTabs, PageHeader, Surface } from "@/components/ui";
import { requireMember } from "@/lib/server/auth/current-user";
import { getEventOverview } from "@/lib/server/event";
import { listMyItems, MAX_ITEMS } from "@/lib/server/wishlist";
import { WISHLIST_TABS } from "@/lib/wishlist-tabs";
import { AddItemForm, ItemRow } from "./wishlist-editor";

export const metadata = { title: "My wishlist · RBS Secret Santa" };

export default async function MyWishlistPage() {
  const user = await requireMember();
  const [items, event] = await Promise.all([listMyItems(user), getEventOverview(user)]);
  const locked = event.wishlistLocked;

  return (
    <Page>
      <PageHeader icon={Gift} title="Wishlists" subtitle="Everyone can see your list. Only your Santa knows it's theirs to shop from.">
        <LinkTabs tabs={WISHLIST_TABS} active="/wishlist" />
      </PageHeader>

      {locked ? (
        <p className="rise flex items-center gap-2 rounded-2xl border border-gold/40 bg-gold/15 px-4 py-3">
          <Lock className="size-4 text-gold-ink" aria-hidden /> Wishlists are locked now, so they can&apos;t be changed.
        </p>
      ) : items.length < MAX_ITEMS ? (
        <Surface className="rise" style={{ "--i": 1 } as React.CSSProperties}>
          <div className="mb-4 flex items-baseline justify-between gap-3">
            <h2 className="font-script text-3xl text-pine">Add your wish</h2>
            <span className="text-sm font-semibold text-muted">
              {MAX_ITEMS - items.length} of {MAX_ITEMS} left
            </span>
          </div>
          <AddItemForm />
        </Surface>
      ) : (
        <p className="rise rounded-2xl bg-gold/15 px-4 py-3">You&apos;ve made all {MAX_ITEMS} wishes. Delete one to add another.</p>
      )}

      {items.length === 0 ? (
        <EmptyState icon={Gift} title="No wishes yet">
          You can make up to {MAX_ITEMS} wishes. Even one helps your Santa a lot. Put your favourite first.
        </EmptyState>
      ) : (
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="font-script text-3xl text-pine">My list</h2>
            <span className="text-sm text-muted">
              {items.length} of {MAX_ITEMS} · favourite first
            </span>
          </div>
          <ol className="space-y-2">
            {items.map((item, i) => (
              <ItemRow key={item.id} item={item} index={i} isFirst={i === 0} isLast={i === items.length - 1} locked={locked} />
            ))}
          </ol>
        </section>
      )}
    </Page>
  );
}
