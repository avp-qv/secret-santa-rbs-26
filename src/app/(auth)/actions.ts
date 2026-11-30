"use server";

import { redirect } from "next/navigation";
import { runAction, type ActionState } from "@/lib/server/action";
import { changePassword, logIn, signUp } from "@/lib/server/auth/accounts";
import {
  clearSessionCookie,
  clientIp,
  readSessionToken,
  requireSignedIn,
  setSessionCookie,
} from "@/lib/server/auth/current-user";
import { revokeSession } from "@/lib/server/auth/sessions";
import { UserError } from "@/lib/server/errors";

export async function loginAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const state = await runAction("login", async () => {
    const { token } = await logIn({ username: form.get("username"), password: form.get("password") }, { ip: await clientIp() });
    await setSessionCookie(token);
  }, { form, fields: ["username"] });
  if (state.error) return state;
  redirect("/");
}

export async function signupAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const state = await runAction("signup", async () => {
    if (form.get("password") !== form.get("confirmPassword")) throw new UserError("The passwords don't match.");
    const { token } = await signUp(
      {
        username: form.get("username"),
        displayName: form.get("displayName"),
        password: form.get("password"),
        isRemote: form.get("isRemote") === "on",
      },
      { ip: await clientIp() },
    );
    await setSessionCookie(token);
  }, { form, fields: ["username", "displayName", "isRemote"] });
  if (state.error) return state;
  redirect("/");
}

export async function changePasswordAction(_prev: ActionState, form: FormData): Promise<ActionState> {
  const user = await requireSignedIn();
  const state = await runAction("change-password", async () => {
    if (form.get("newPassword") !== form.get("confirmPassword")) throw new UserError("The new passwords don't match.");
    const { token } = await changePassword(user, {
      currentPassword: form.get("currentPassword"),
      newPassword: form.get("newPassword"),
    });
    await setSessionCookie(token);
  });
  if (state.error) return state;
  redirect("/");
}

export async function logoutAction(): Promise<void> {
  const token = await readSessionToken();
  if (token) await revokeSession(token);
  await clearSessionCookie();
  redirect("/login");
}
