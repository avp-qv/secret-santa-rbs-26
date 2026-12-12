"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { requireAdmin } from "@/lib/server/auth/current-user";
import {
  generateAssignments,
  lockAssignments,
  resetAssignments,
  revealDraw,
  setRegistrationOpen,
} from "@/lib/server/draw/admin";

function refresh() {
  revalidatePath("/admin/draw");
  revalidatePath("/");
  revalidatePath("/reveal");
  revalidatePath("/hints");
  revalidatePath("/mission");
}

export async function drawAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const op = form.get("op");
  return runAction(`admin.draw.${String(op).slice(0, 20)}`, async () => {
    switch (op) {
      case "close-registration":
        await setRegistrationOpen(admin, false);
        break;
      case "reopen-registration":
        await setRegistrationOpen(admin, true);
        break;
      case "generate": {
        const { participants } = await generateAssignments(admin);
        refresh();
        return { success: `Names drawn for ${participants} people. Everyone can spin now.` };
      }
      case "lock":
        await lockAssignments(admin);
        break;
      case "reset":
        await resetAssignments(admin, form.get("confirmation"));
        break;
      case "reveal":
        await revealDraw(admin, form.get("confirmation"));
        refresh();
        return { success: "It's out! Everyone can see the Big Reveal now." };
      default:
        return { error: "Unknown action." };
    }
    refresh();
    return { success: "Done." };
  });
}
