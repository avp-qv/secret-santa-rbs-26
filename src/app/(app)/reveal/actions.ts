"use server";

import { requireMember } from "@/lib/server/auth/current-user";
import { revealToken } from "@/lib/server/draw/reveal";

export async function pollRevealAction(): Promise<string> {
  return revealToken(await requireMember());
}
