"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { requireMember } from "@/lib/server/auth/current-user";
import { dismissNotice, markInboxRead, reportMessage, sendMessage } from "@/lib/server/messages";

/** Takes only the text: the recipient is always the sender's own Santa. */
export async function sendMessageAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction(
    "messages.send",
    async () => {
      await sendMessage(user, form.get("body"));
      revalidatePath("/messages");
      revalidatePath("/");
      return { success: "Sent anonymously to your Santa." };
    },
    { form, fields: ["body"] },
  );
}

export async function reportMessageAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction("messages.report", async () => {
    await reportMessage(user, form.get("messageId"), form.get("reason"));
    revalidatePath("/messages");
    return { success: "Reported. An admin will take a look." };
  });
}

export async function dismissNoticeAction(form: FormData): Promise<void> {
  const user = await requireMember();
  await dismissNotice(user, form.get("noticeId"));
  revalidatePath("/messages");
  revalidatePath("/");
}

/**
 * Called by the page once the inbox is actually on screen (never during render
 * or prefetch). Revalidating the layout clears the unread badges in the header
 * and on the dashboard straight away.
 */
export async function markInboxReadAction(): Promise<void> {
  const user = await requireMember();
  await markInboxRead(user);
  revalidatePath("/", "layout");
}
