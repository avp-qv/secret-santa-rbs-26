import { HatGlasses } from "lucide-react";
import { Snowfall, StringLights } from "@/components/festive/effects";
import { Page } from "@/components/page";
import { Poller } from "@/components/poller";
import { PageHeader } from "@/components/ui";
import { requireMember } from "@/lib/server/auth/current-user";
import { getHintBoard, hintBoardToken } from "@/lib/server/hints";
import { pollHintsAction } from "./actions";
import { DropHint } from "./drop-hint";
import { HintBoardView } from "./hint-board";
import { MembersProvider } from "./mentions-ui";
import "./hints.css";

export const metadata = { title: "Hint Board · RBS Secret Santa" };

// One page for everyone, filtered in the browser: no per-person URL reaches the
// server. Nothing on it says who wrote a hint, to anyone (admins included).
export default async function HintBoardPage() {
  const user = await requireMember();
  const [board, token] = await Promise.all([getHintBoard(user), hintBoardToken(user)]);

  return (
    <Page>
      <MembersProvider members={board.members}>
        <PageHeader icon={HatGlasses} title="The Secret Hint Board 🕵️" subtitle="Your Santa is dropping clues… Can you figure out who's behind the gift?">
          <DropHint posting={board.posting} mine={board.mine} />
        </PageHeader>
        <Poller token={token} poll={pollHintsAction} fast={8000} slow={30000} />
        <section
          aria-label="Hints"
          className="rise relative isolate rounded-[2rem] bg-gradient-to-b from-pine-deep via-pine to-pine-light px-3 pt-14 pb-10 shadow-[var(--shadow-lift)] sm:px-6 lg:px-8"
          style={{ "--i": 1 } as React.CSSProperties}
        >
          {/* Not clipped by the section, so mention suggestions can spill over its edge. */}
          <Snowfall count={26} className="-z-10 rounded-[2rem]" />
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 overflow-hidden rounded-t-[2rem]">
            <StringLights count={22} />
          </div>
          <HintBoardView hints={board.hints} isAdmin={user.role === "admin"} />
        </section>
      </MembersProvider>
    </Page>
  );
}
