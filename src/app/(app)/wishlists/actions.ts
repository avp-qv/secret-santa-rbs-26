"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { setItemHidden, setWishlistLocked } from "@/lib/server/wishlist";

function refresh() {
  revalidatePath("/wishlists");
  revalidatePath("/wishlist");
  revalidatePath("/");
}

export async function setItemHiddenAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction("wishlist.moderate", async () => {
    await setItemHidden(admin, form.get("itemId"), form.get("hidden") === "true");
    refresh();
  });
}

export async function setWishlistLockedAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction("wishlist.lock", async () => {
    await setWishlistLocked(admin, form.get("locked") === "true");
    refresh();
  });
}
