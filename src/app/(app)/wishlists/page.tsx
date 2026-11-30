import { Gift } from "lucide-react";
import { Page } from "@/components/page";
import { LinkTabs, PageHeader } from "@/components/ui";
import { formatInr } from "@/lib/format";
import { requireMember } from "@/lib/server/auth/current-user";
import { getEventOverview } from "@/lib/server/event";
import { listBoard } from "@/lib/server/wishlist";
import { WISHLIST_TABS } from "@/lib/wishlist-tabs";
import { Board, LockToggle } from "./board";

export const metadata = { title: "Wishlists · RBS Secret Santa" };

// One page for everyone, filtered in the browser: no per-person URL ever
// reaches the server, so request logs can't show whose list someone kept viewing.
export default async function WishlistBoardPage() {
  const viewer = await requireMember();
  const [board, event] = await Promise.all([listBoard(viewer), getEventOverview(viewer)]);
  const isAdmin = viewer.role === "admin";

  return (
    <Page>
      <PageHeader
        icon={Gift}
        title="Wishlists"
        subtitle={
          <>
            {event.wishlistLocked ? "Wishlists are locked." : "Lists can still change until they're locked."}
            {event.budgetInr !== null && ` Budget: about ${formatInr(event.budgetInr)}.`}
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          {isAdmin && <LockToggle locked={event.wishlistLocked} />}
          <LinkTabs tabs={WISHLIST_TABS} active="/wishlists" />
        </div>
      </PageHeader>
      <Board entries={board} isAdmin={isAdmin} />
    </Page>
  );
}
