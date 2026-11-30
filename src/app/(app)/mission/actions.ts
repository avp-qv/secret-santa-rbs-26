"use server";

import { runAction, type ActionState } from "@/lib/server/action";
import { requireMember } from "@/lib/server/auth/current-user";
import { spin, type ChildView } from "@/lib/server/draw/mission";

export type SpinResult = ActionState & { child?: ChildView; firstReveal?: boolean };

/**
 * Takes no arguments on purpose: the caller is identified by the session only,
 * so nothing the browser sends can point the spin at anyone else.
 *
 * No revalidatePath here: that would re-render /mission as "revealed" inside
 * this response and replace the wheel mid-spin. Pages are dynamic and uncached,
 * so the next visit shows the revealed state anyway.
 */
export async function spinAction(): Promise<SpinResult> {
  const user = await requireMember();
  return runAction<SpinResult>("spin", () => spin(user));
}
