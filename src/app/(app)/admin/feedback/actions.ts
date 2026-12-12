"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { deleteFeedback } from "@/lib/server/feedback";

export async function deleteFeedbackAction(form: FormData): Promise<void> {
  const admin = await requireAdmin();
  await deleteFeedback(admin, form.get("feedbackId"));
  revalidatePath("/admin/feedback");
}
