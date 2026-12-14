"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { requireAdmin, requireMember } from "@/lib/server/auth/current-user";
import {
  addHintComment,
  adminDeleteHint,
  adminDeleteHintComment,
  deleteMyHint,
  deleteMyHintComment,
  hintBoardToken,
  postHint,
  setHintCommentHidden,
  setHintHidden,
} from "@/lib/server/hints";

/** The sender always comes from the session; the form only names the recipient and the text. */
export async function dropHintAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction(
    "hints.post",
    async () => {
      await postHint(user, form.get("recipient"), form.get("body"));
      revalidatePath("/hints");
      return { success: "Your hint has been dropped! Stay mysterious! 🎅" };
    },
    { form, fields: ["recipient", "body"] },
  );
}

export async function deleteHintAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction("hints.delete", async () => {
    await deleteMyHint(user, form.get("hintId"));
    revalidatePath("/hints");
    return { success: "Hint deleted." };
  });
}

export async function setHintHiddenAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction("hints.moderate", async () => {
    await setHintHidden(admin, form.get("hintId"), form.get("hidden") === "true");
    revalidatePath("/hints");
  });
}

/** Signed comments and guesses under a hint; the author always comes from the session. */
export async function commentAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction(
    "hints.comment",
    async () => {
      await addHintComment(user, form.get("hintId"), form.get("body"), form.get("guess") === "true", form.get("parentId"));
      revalidatePath("/hints");
      return { success: form.get("guess") === "true" ? "Guess locked in! 🔍" : form.get("parentId") ? "Reply posted." : "Comment posted." };
    },
    { form, fields: ["body", "guess"] },
  );
}

export async function deleteCommentAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction("hints.comment_delete", async () => {
    await deleteMyHintComment(user, form.get("commentId"));
    revalidatePath("/hints");
  });
}

export async function setCommentHiddenAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction("hints.comment_moderate", async () => {
    await setHintCommentHidden(admin, form.get("commentId"), form.get("hidden") === "true");
    revalidatePath("/hints");
  });
}

/** Admin only: removes a hint (and its comments) for good. */
export async function adminDeleteHintAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction("hints.admin_delete", async () => {
    await adminDeleteHint(admin, form.get("hintId"));
    revalidatePath("/hints");
  });
}

/** Admin only: removes anyone's comment for good. */
export async function adminDeleteCommentAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction("hints.admin_comment_delete", async () => {
    await adminDeleteHintComment(admin, form.get("commentId"));
    revalidatePath("/hints");
  });
}

/** Polled while the board is open; the page refreshes when the value changes. */
export async function pollHintsAction(): Promise<string> {
  const user = await requireMember();
  return hintBoardToken(user);
}
