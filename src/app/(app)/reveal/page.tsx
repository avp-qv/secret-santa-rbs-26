import { PartyPopper } from "lucide-react";
import { Page } from "@/components/page";
import { Poller } from "@/components/poller";
import { PageHeader } from "@/components/ui";
import { requireMember } from "@/lib/server/auth/current-user";
import { getReveal, revealToken } from "@/lib/server/draw/reveal";
import { pollRevealAction } from "./actions";
import { RevealShow } from "./reveal-show";
import { WaitingRoom } from "./waiting-room";
import "./reveal.css";

export const metadata = { title: "The Big Reveal · RBS Secret Santa" };

export default async function RevealPage() {
  const user = await requireMember();
  const [view, token] = await Promise.all([getReveal(user), revealToken(user)]);

  return (
    <Page className="mx-auto max-w-3xl">
      <PageHeader
        icon={PartyPopper}
        title="The Big Reveal"
        subtitle={view.kind === "waiting" ? "The curtain opens soon." : "Ho ho hold on to your hats."}
      />
      {view.kind === "waiting" ? (
        <>
          <WaitingRoom
            revealAt={view.revealAt?.toISOString() ?? null}
            serverNow={view.serverNow.toISOString()}
            participantCount={view.participantCount}
            drawn={view.state === "generated" || view.state === "locked"}
          />
          <Poller token={token} poll={pollRevealAction} fast={4000} slow={15000} />
        </>
      ) : (
        <RevealShow view={view} />
      )}
    </Page>
  );
}
