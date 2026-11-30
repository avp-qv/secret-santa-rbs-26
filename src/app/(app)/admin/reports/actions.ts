"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { resolveReport } from "@/lib/server/admin/moderation";
import { requireAdmin } from "@/lib/server/auth/current-user";

export async function resolveReportAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction("admin.reports.resolve", async () => {
    await resolveReport(admin, { reportId: form.get("reportId"), action: form.get("action") });
    revalidatePath("/admin/reports");
    return { success: form.get("action") === "hide_and_warn" ? "Hidden, and the sender has been warned privately." : "Done." };
  });
}
