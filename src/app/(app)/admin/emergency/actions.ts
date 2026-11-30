"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import {
  decideRequest,
  dismissAdminNotices,
  emergencyReset,
  requestAccess,
  viewAccess,
  type Revealed,
} from "@/lib/server/admin/break-glass";
import { requireAdmin } from "@/lib/server/auth/current-user";

function refresh() {
  revalidatePath("/admin", "layout");
}

export async function requestAccessAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction(
    "admin.break-glass.request",
    async () => {
      const { needsApproval } = await requestAccess(admin, {
        scope: form.get("scope"),
        targetId: form.get("targetId") || null,
        reason: form.get("reason"),
        confirmation: form.get("confirmation"),
      });
      refresh();
      return {
        success: needsApproval
          ? "Request sent. The other admin has been notified and must approve it."
          : "You are the only admin, so this was approved straight away and logged.",
      };
    },
    { form, fields: ["scope", "targetId", "reason"] },
  );
}

export async function decideAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction("admin.break-glass.decide", async () => {
    const approve = form.get("decision") === "approve";
    await decideRequest(admin, form.get("requestId"), approve);
    refresh();
    return { success: approve ? "Approved for 10 minutes." : "Rejected." };
  });
}

export type RevealState = ActionState & { revealed?: Revealed };

/** The answer travels only in this response; it is never rendered into a page or stored. */
export async function viewAction(_prev: RevealState, form: FormData): Promise<RevealState> {
  const admin = await requireAdmin();
  return runAction<RevealState>("admin.break-glass.view", async () => ({ revealed: await viewAccess(admin, form.get("requestId")) }));
}

export async function emergencyResetAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  return runAction("admin.break-glass.reset", async () => {
    await emergencyReset(admin, form.get("requestId"), form.get("confirmation"));
    revalidatePath("/", "layout");
    return { success: "The draw has been reset. Registration is closed; you can draw names again." };
  });
}

export async function dismissNoticesAction(): Promise<void> {
  const admin = await requireAdmin();
  await dismissAdminNotices(admin);
  refresh();
}
