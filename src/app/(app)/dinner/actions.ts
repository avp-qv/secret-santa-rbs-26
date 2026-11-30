"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { requireMember } from "@/lib/server/auth/current-user";
import { castVote, type Poll } from "@/lib/server/polls";

export async function voteAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireMember();
  return runAction("poll.vote", async () => {
    // castVote rejects anything that isn't a known poll.
    await castVote(form.get("poll") as Poll, user, form.get("optionId"));
    revalidatePath("/dinner");
    revalidatePath("/");
    return { success: "Vote saved. You can change it until voting closes." };
  });
}
