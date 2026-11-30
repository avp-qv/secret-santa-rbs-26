"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { DATE_FIELDS, updateSettings } from "@/lib/server/admin/settings";
import { requireAdmin } from "@/lib/server/auth/current-user";

const FIELDS = [...Object.keys(DATE_FIELDS), "budgetInr", "signupRequiresApproval", "rulesMd", "timelineMd", "announcement"];

export async function updateSettingsAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction(
    "admin.settings",
    async () => {
      await updateSettings(admin, {
        dates: Object.fromEntries(Object.keys(DATE_FIELDS).map((k) => [k, form.get(k)])),
        budgetInr: form.get("budgetInr"),
        signupRequiresApproval: form.get("signupRequiresApproval") === "on",
        rulesMd: form.get("rulesMd"),
        timelineMd: form.get("timelineMd"),
        announcement: form.get("announcement"),
      });
      revalidatePath("/", "layout");
      return { success: "Saved." };
    },
    { form, fields: FIELDS },
  );
}
