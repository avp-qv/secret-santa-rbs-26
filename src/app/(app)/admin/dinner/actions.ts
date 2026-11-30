"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { addOption, removeOption, updateOption, updateVoting, type Poll } from "@/lib/server/polls";

// Every form carries a hidden `poll` field; the poll functions reject unknown values.
const pollOf = (form: FormData) => form.get("poll") as Poll;

function refresh() {
  revalidatePath("/admin/dinner");
  revalidatePath("/dinner");
}

export async function addOptionAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction(
    "admin.poll.add",
    async () => {
      await addOption(pollOf(form), admin, { label: form.get("label"), description: form.get("description") });
      refresh();
      return { success: "Option added." };
    },
    { form, fields: ["label", "description"] },
  );
}

export async function updateOptionAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction("admin.poll.update", async () => {
    await updateOption(pollOf(form), admin, form.get("optionId"), { label: form.get("label"), description: form.get("description") });
    refresh();
    return { success: "Saved." };
  });
}

export async function removeOptionAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction("admin.poll.remove", async () => {
    const { clearedVotes } = await removeOption(pollOf(form), admin, form.get("optionId"));
    refresh();
    return { success: clearedVotes > 0 ? `Removed. ${clearedVotes} vote(s) were cleared.` : "Removed." };
  });
}

export async function updateVotingAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction(
    "admin.poll.voting",
    async () => {
      await updateVoting(pollOf(form), admin, { status: form.get("status"), closesAt: form.get("closesAt"), visibility: form.get("visibility") });
      refresh();
      revalidatePath("/");
      return { success: "Saved." };
    },
    { form, fields: ["status", "closesAt", "visibility"] },
  );
}
