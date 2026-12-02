"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { requireMember } from "@/lib/server/auth/current-user";
import { addItem, deleteItem, moveItem, updateItem } from "@/lib/server/wishlist";
import { MAX_LINKS } from "@/lib/wishlist-links";

const LINK_FIELDS = Array.from({ length: MAX_LINKS }, (_, i) => `link${i + 1}`);

function itemInput(form: FormData) {
  return {
    text: form.get("text"),
    priority: form.get("priority"),
    links: LINK_FIELDS.map((f) => form.get(f)),
    note: form.get("note"),
    images: form.getAll("image"),
    removeImages: form.getAll("removeImage"),
  };
}

const ITEM_FIELDS = (form: FormData) => ({ form, fields: ["text", "priority", "note", ...LINK_FIELDS] });

function refresh() {
  revalidatePath("/wishlist");
  revalidatePath("/wishlists");
  revalidatePath("/");
}

export async function addItemAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction("wishlist.add", async () => {
    await addItem(user, itemInput(form));
    refresh();
    return { success: "Added to your wishlist." };
  }, ITEM_FIELDS(form));
}

export async function updateItemAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction("wishlist.update", async () => {
    await updateItem(user, form.get("itemId"), itemInput(form));
    refresh();
    return { success: "Saved." };
  }, ITEM_FIELDS(form));
}

export async function deleteItemAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction("wishlist.delete", async () => {
    await deleteItem(user, form.get("itemId"));
    refresh();
  });
}

export async function moveItemAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction("wishlist.move", async () => {
    await moveItem(user, form.get("itemId"), form.get("direction"));
    refresh();
  });
}
