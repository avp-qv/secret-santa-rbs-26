"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { requireMember } from "@/lib/server/auth/current-user";
import { dismissNotice, markThreadRead, reportMessage, sendMessage, threadsToken, type ThreadSide } from "@/lib/server/messages";
import { deleteGroupMessage, groupChatToken, sendGroupMessage } from "@/lib/server/group-chat";

export async function sendGroupMessageAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction(
    "group.send",
    async () => {
      await sendGroupMessage(user, form.get("body"));
      revalidatePath("/messages");
      return { success: "Sent!" };
    },
    { form, fields: ["body"] },
  );
}

export async function deleteGroupMessageAction(form: FormData): Promise<void> {
  const user = await requireMember();
  await deleteGroupMessage(user, form.get("messageId"));
  revalidatePath("/messages");
}

/** Takes only the text and which conversation: the person is always the sender's own Santa or Child. */
export async function sendMessageAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction(
    "messages.send",
    async () => {
      const to = form.get("to");
      await sendMessage(user, form.get("body"), to);
      revalidatePath("/messages");
      revalidatePath("/");
      return { success: to === "child" ? "Sent anonymously to your Child." : "Sent anonymously to your Santa." };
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
 * Called by the page once a conversation is actually on screen (never during
 * render or prefetch). Revalidating the layout clears the unread badges in the
 * header and on the dashboard straight away.
 */
export async function markThreadReadAction(side: ThreadSide): Promise<void> {
  const user = await requireMember();
  await markThreadRead(user, side);
  revalidatePath("/", "layout");
}

/** Polled while the messages page is open; the page refreshes when the value changes. */
export async function pollMessagesAction(): Promise<string> {
  const user = await requireMember();
  return `${await threadsToken(user)}|${await groupChatToken(user)}`;
}
