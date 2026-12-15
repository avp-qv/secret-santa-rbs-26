"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { requireMember } from "@/lib/server/auth/current-user";
import { deleteThanks, postThanks, updateThanks } from "@/lib/server/thanks";

export async function postThanksAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction(
    "thanks.post",
    async () => {
      await postThanks(user, form.get("body"), form.getAll("image"));
      revalidatePath("/thanks");
      return { success: "Your note is on the wall. Santa will smile. 💖" };
    },
    { form, fields: ["body"] },
  );
}

export async function deleteThanksAction(form: FormData): Promise<void> {
  const user = await requireMember();
  await deleteThanks(user, form.get("noteId"));
  revalidatePath("/thanks");
}

export async function editThanksAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction(
    "thanks.edit",
    async () => {
      await updateThanks(user, form.get("noteId"), form.get("body"), form.getAll("keepImage"), form.getAll("image"));
      revalidatePath("/thanks");
      return { success: "Note updated." };
    },
    { form, fields: ["body"] },
  );
}
