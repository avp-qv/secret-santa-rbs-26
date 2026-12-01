import type { ReactNode } from "react";
import { Snowflake, Sparkles, UserX } from "lucide-react";
import { Snowfall, StringLights } from "@/components/festive/effects";
import { Page } from "@/components/page";
import { EmptyState, PageHeader } from "@/components/ui";
import { requireMember } from "@/lib/server/auth/current-user";
import { getMission, wheelNames } from "@/lib/server/draw/mission";
import { ChildCard } from "./child-card";
import { SpinWheel } from "./spin-wheel";
import "./mission.css";

function GreenPanel({ children }: { children: ReactNode }) {
  return (
    <section className="rise relative isolate overflow-hidden rounded-[2rem] bg-gradient-to-b from-pine-deep via-pine to-pine-light px-4 pt-14 pb-10 shadow-[var(--shadow-lift)]">
      <Snowfall count={30} />
      <div aria-hidden className="absolute inset-x-0 top-0">
        <StringLights count={20} />
      </div>
      <div aria-hidden className="absolute -bottom-24 left-1/2 -z-10 size-96 -translate-x-1/2 rounded-full bg-gold/15 blur-3xl" />
      {children}
    </section>
  );
}

// The title stays generic: the Child's name must never end up in browser
// history, tab titles or bookmarks.
export const metadata = { title: "My mission · RBS Secret Santa" };

export default async function MissionPage() {
  const user = await requireMember();
  const mission = await getMission(user);

  return (
    <Page className="mx-auto max-w-2xl">
      <PageHeader icon={Sparkles} title="My mission" subtitle="Find out who you're Secret Santa for, then make their Christmas." />
      {mission.kind === "not_drawn" && (
        <EmptyState icon={Snowflake} title="Names haven't been drawn yet">
          Once Sai or Alan draws them, come back here to spin the wheel.
        </EmptyState>
      )}
      {mission.kind === "not_in_draw" && (
        <EmptyState icon={UserX} title="You're not in this draw">
          You joined after names were drawn. Please talk to Sai or Alan.
        </EmptyState>
      )}
      {mission.kind === "ready_to_spin" && (
        <GreenPanel>
          <SpinWheel names={await wheelNames(user)} assignmentChanged={mission.assignmentChanged} />
        </GreenPanel>
      )}
      {mission.kind === "revealed" && (
        <GreenPanel>
          <ChildCard child={mission.child} startHidden />
        </GreenPanel>
      )}
    </Page>
  );
}
