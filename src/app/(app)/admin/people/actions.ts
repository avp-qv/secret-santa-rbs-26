"use server";

import { revalidatePath } from "next/cache";
import { runAction, type ActionState } from "@/lib/server/action";
import { approveUser, createAccount, deleteAccount, disableUser, enableUser, resetPassword } from "@/lib/server/admin/people";
import { requireAdmin } from "@/lib/server/auth/current-user";
import { dropOut, lateJoin } from "@/lib/server/draw/changes";
import type { SessionUser } from "@/lib/server/auth/sessions";

const SUCCESS: Record<string, string> = {
  approve: "Approved.",
  disable: "Disabled.",
  enable: "Enabled.",
  "drop-out": "Removed from the draw. One Santa's assignment changed and they've been asked to spin again.",
  "late-join": "Added to the draw. One Santa's assignment changed and they've been asked to spin again.",
  delete: "Account deleted.",
};

const handlers: Record<string, (admin: SessionUser, form: FormData) => Promise<void>> = {
  approve: (a, f) => approveUser(a, f.get("userId")),
  disable: (a, f) => disableUser(a, f.get("userId")),
  enable: (a, f) => enableUser(a, f.get("userId")),
  "drop-out": (a, f) => dropOut(a, f.get("userId")),
  "late-join": (a, f) => lateJoin(a, f.get("userId")),
  delete: (a, f) => deleteAccount(a, f.get("userId"), f.get("confirmUsername")),
};

export async function personAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const op = String(form.get("op"));
  const handler = Object.hasOwn(handlers, op) ? handlers[op] : undefined;
  if (!handler) return { error: "Unknown action." };
  return runAction(`admin.person.${op}`, async () => {
    await handler(admin, form);
    revalidatePath("/admin", "layout");
    return { success: SUCCESS[op] };
  });
}

export type TempPasswordState = ActionState & { tempPassword?: string; username?: string };

export async function resetPasswordAction(_prev: TempPasswordState, form: FormData): Promise<TempPasswordState> {
  const admin = await requireAdmin();
  return runAction<TempPasswordState>("admin.reset-password", () => resetPassword(admin, form.get("userId")));
}

export async function createAccountAction(_prev: TempPasswordState, form: FormData): Promise<TempPasswordState> {
  const admin = await requireAdmin();
  return runAction<TempPasswordState>(
    "admin.create-account",
    async () => {
      const result = await createAccount(admin, {
        username: form.get("username"),
        displayName: form.get("displayName"),
        isRemote: form.get("isRemote") === "on",
      });
      revalidatePath("/admin/people");
      return result;
    },
    { form, fields: ["username", "displayName", "isRemote"] },
  );
}
