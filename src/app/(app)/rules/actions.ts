"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { requireMember } from "@/lib/server/auth/current-user";
import { submitFeedback } from "@/lib/server/feedback";

export async function sendFeedbackAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction(
    "feedback.send",
    async () => {
      await submitFeedback(user, { rating: form.get("rating"), body: form.get("body"), anonymous: form.get("anonymous") });
      revalidatePath("/admin/feedback");
      return { success: "Thank you! The admins got your feedback. 💌" };
    },
    { form, fields: ["rating", "body"] },
  );
}
